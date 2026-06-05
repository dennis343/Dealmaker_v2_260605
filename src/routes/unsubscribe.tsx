import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export const Route = createFileRoute('/unsubscribe')({
  component: UnsubscribePage,
  validateSearch: (s: Record<string, unknown>) => ({ token: (s.token as string) || '' }),
})

function UnsubscribePage() {
  const { token } = Route.useSearch()
  const [state, setState] = useState<'loading' | 'valid' | 'invalid' | 'already' | 'done' | 'error'>('loading')

  useEffect(() => {
    if (!token) { setState('invalid'); return }
    fetch(`/email/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(r => r.json())
      .then(d => {
        if (d.valid) setState('valid')
        else if (d.reason === 'already_unsubscribed') setState('already')
        else setState('invalid')
      })
      .catch(() => setState('error'))
  }, [token])

  const confirm = async () => {
    setState('loading')
    const r = await fetch('/email/unsubscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    const d = await r.json()
    setState(d.success ? 'done' : d.reason === 'already_unsubscribed' ? 'already' : 'error')
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
      <Card className="max-w-md w-full p-8 space-y-4">
        <h1 className="font-serif text-2xl">E-Mail-Benachrichtigungen abbestellen</h1>
        {state === 'loading' && <p className="text-muted-foreground">Lade…</p>}
        {state === 'valid' && (
          <>
            <p className="text-sm text-muted-foreground">
              Möchtest du keine Benachrichtigungs-E-Mails mehr erhalten?
            </p>
            <Button onClick={confirm} className="w-full">Abbestellen bestätigen</Button>
          </>
        )}
        {state === 'done' && <p className="text-sm">Du wurdest erfolgreich abgemeldet.</p>}
        {state === 'already' && <p className="text-sm">Du bist bereits abgemeldet.</p>}
        {state === 'invalid' && <p className="text-sm text-destructive">Ungültiger oder abgelaufener Link.</p>}
        {state === 'error' && <p className="text-sm text-destructive">Ein Fehler ist aufgetreten.</p>}
      </Card>
    </div>
  )
}
