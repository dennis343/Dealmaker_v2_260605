import {
  Body, Button, Container, Head, Heading, Html, Preview, Section, Text,
} from '@react-email/components'
import type { TemplateEntry } from './registry'

const SITE_NAME = 'DealMaker CRM'
const APP_URL = 'https://pvb.eskalator.app'

interface NotificationEmailProps {
  title?: string
  body?: string
  link?: string
  recipientName?: string
}

const NotificationEmail = ({
  title = 'Neue Benachrichtigung',
  body = '',
  link = '',
  recipientName,
}: NotificationEmailProps) => {
  const fullLink = link?.startsWith('http') ? link : `${APP_URL}${link || ''}`
  return (
    <Html lang="de">
      <Head />
      <Preview>{title}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>{title}</Heading>
          {recipientName && (
            <Text style={text}>Hallo {recipientName},</Text>
          )}
          {body && <Text style={text}>{body}</Text>}
          {link && (
            <Section style={{ textAlign: 'center', margin: '32px 0' }}>
              <Button href={fullLink} style={button}>
                Im CRM ansehen
              </Button>
            </Section>
          )}
          <Text style={footer}>
            Diese Nachricht stammt aus deinem {SITE_NAME}.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: NotificationEmail,
  subject: (d: Record<string, any>) => d.title || 'Neue Benachrichtigung',
  displayName: 'CRM-Benachrichtigung',
  previewData: {
    title: 'Neuer Lead zugewiesen',
    body: 'Maria Müller (BAFA-Förderung)',
    link: '/leads/abc',
    recipientName: 'Dennis',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'system-ui, -apple-system, sans-serif' }
const container = { padding: '32px 24px', maxWidth: '560px', margin: '0 auto' }
const h1 = { fontSize: '22px', fontWeight: 600, color: '#0f172a', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#334155', lineHeight: '1.6', margin: '0 0 16px' }
const button = {
  backgroundColor: '#0f172a',
  color: '#ffffff',
  padding: '12px 24px',
  borderRadius: '8px',
  textDecoration: 'none',
  fontSize: '14px',
  fontWeight: 500,
  display: 'inline-block',
}
const footer = { fontSize: '12px', color: '#94a3b8', margin: '40px 0 0', borderTop: '1px solid #e2e8f0', paddingTop: '20px' }
