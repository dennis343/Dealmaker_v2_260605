import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'
import { render } from '@react-email/components'
import { supabaseAdmin } from '@/integrations/supabase/client.server'
import { template as notificationTemplate } from '@/lib/email-templates/notification'

const SITE_NAME = 'DealMaker CRM'
const SENDER_DOMAIN = 'notify.beleg.eskalator.ag'
const FROM_DOMAIN = 'notify.beleg.eskalator.ag'
const BATCH_SIZE = 50

// Notification types that should trigger an email by default
const EMAIL_TYPES = new Set([
  'lead_assigned',
  'task_assigned',
  'deal_won',
  'deal_lost',
  'calendly_event',
])

function genToken(): string {
  const b = new Uint8Array(32)
  crypto.getRandomValues(b)
  return Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('')
}

async function getOrCreateUnsubToken(email: string): Promise<string | null> {
  const normalized = email.toLowerCase()
  const { data: existing } = await supabaseAdmin
    .from('email_unsubscribe_tokens')
    .select('token, used_at')
    .eq('email', normalized)
    .maybeSingle()
  if (existing && !existing.used_at) return existing.token
  if (existing?.used_at) return null
  const token = genToken()
  await supabaseAdmin
    .from('email_unsubscribe_tokens')
    .upsert({ email: normalized, token } as any, { onConflict: 'email' })
  const { data: stored } = await supabaseAdmin
    .from('email_unsubscribe_tokens')
    .select('token')
    .eq('email', normalized)
    .maybeSingle()
  return stored?.token ?? null
}

export const Route = createFileRoute('/api/public/notification-emails')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth: require service role bearer or CRON_SECRET
        const authHeader = request.headers.get('Authorization') || ''
        const bearer = authHeader.replace(/^Bearer\s+/i, '').trim()
        const cronKey = request.headers.get('x-cron-key') || ''
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
        const cronSecret = process.env.CRON_SECRET
        const ok = (serviceKey && bearer === serviceKey) || (cronSecret && cronKey === cronSecret)
        if (!ok) {
          return new Response('Unauthorized', { status: 401 })
        }

        // Pull pending notifications
        const { data: pending, error } = await supabaseAdmin
          .from('notifications')
          .select('id, user_id, organization_id, type, title, body, link')
          .is('email_dispatched_at', null)
          .eq('email_skip', false)
          .order('created_at', { ascending: true })
          .limit(BATCH_SIZE)

        if (error) {
          console.error('notification-emails: read failed', error)
          return Response.json({ error: 'read_failed' }, { status: 500 })
        }
        if (!pending?.length) return Response.json({ processed: 0 })

        let sent = 0
        let skipped = 0

        for (const n of pending) {
          try {
            // Skip types not configured for email
            if (!EMAIL_TYPES.has(n.type)) {
              await supabaseAdmin.from('notifications')
                .update({ email_dispatched_at: new Date().toISOString(), email_skip: true } as any)
                .eq('id', n.id)
              skipped++
              continue
            }

            // Resolve recipient email + name
            const { data: profile } = await supabaseAdmin
              .from('profiles')
              .select('email, full_name')
              .eq('id', n.user_id)
              .maybeSingle()

            if (!profile?.email) {
              await supabaseAdmin.from('notifications')
                .update({ email_dispatched_at: new Date().toISOString(), email_skip: true } as any)
                .eq('id', n.id)
              skipped++
              continue
            }

            const recipient = profile.email.toLowerCase()

            // Suppression check
            const { data: suppressed } = await supabaseAdmin
              .from('suppressed_emails')
              .select('email')
              .eq('email', recipient)
              .maybeSingle()
            if (suppressed) {
              await supabaseAdmin.from('notifications')
                .update({ email_dispatched_at: new Date().toISOString(), email_skip: true } as any)
                .eq('id', n.id)
              skipped++
              continue
            }

            const unsubToken = await getOrCreateUnsubToken(recipient)
            if (!unsubToken) {
              skipped++
              continue
            }

            // Render
            const element = React.createElement(notificationTemplate.component, {
              title: n.title,
              body: n.body ?? '',
              link: n.link ?? '',
              recipientName: profile.full_name?.split(' ')[0],
            })
            const html = await render(element)
            const text = await render(element, { plainText: true })

            const messageId = crypto.randomUUID()
            const subject = typeof notificationTemplate.subject === 'function'
              ? notificationTemplate.subject({ title: n.title })
              : notificationTemplate.subject

            await supabaseAdmin.from('email_send_log').insert({
              message_id: messageId,
              template_name: 'notification',
              recipient_email: recipient,
              status: 'pending',
            } as any)

            const { error: enqErr } = await supabaseAdmin.rpc('enqueue_email' as any, {
              queue_name: 'transactional_emails',
              payload: {
                message_id: messageId,
                to: recipient,
                from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
                sender_domain: SENDER_DOMAIN,
                subject,
                html,
                text,
                purpose: 'transactional',
                label: 'notification',
                idempotency_key: `notif-${n.id}`,
                unsubscribe_token: unsubToken,
                queued_at: new Date().toISOString(),
              },
            } as any)

            if (enqErr) {
              console.error('notification-emails: enqueue failed', enqErr)
              continue
            }

            await supabaseAdmin.from('notifications')
              .update({ email_dispatched_at: new Date().toISOString() } as any)
              .eq('id', n.id)
            sent++
          } catch (e) {
            console.error('notification-emails: error processing', n.id, e)
          }
        }

        return Response.json({ processed: pending.length, sent, skipped })
      },
    },
  },
})
