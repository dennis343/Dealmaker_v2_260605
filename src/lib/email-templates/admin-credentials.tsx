import * as React from 'react'
import {
  Body, Button, Container, Head, Heading, Html, Preview, Section, Text,
} from '@react-email/components'
import type { TemplateEntry } from './registry'

interface AdminCredentialsProps {
  email?: string
  tempPassword?: string
  loginUrl?: string
  siteName?: string
}

const AdminCredentialsEmail = ({
  email = 'you@example.com',
  tempPassword = 'TempPass123!',
  loginUrl = 'https://example.com/login',
  siteName = 'Anwalt',
}: AdminCredentialsProps) => (
  <Html lang="de" dir="ltr">
    <Head />
    <Preview>Deine Zugangsdaten für {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>Willkommen bei {siteName}</Heading>
        <Text style={text}>
          Ein Administrator hat ein Konto für Dich angelegt. Mit den folgenden
          Zugangsdaten kannst Du Dich anmelden:
        </Text>
        <Section style={box}>
          <Text style={label}>E-Mail</Text>
          <Text style={value}>{email}</Text>
          <Text style={label}>Temporäres Passwort</Text>
          <Text style={value}>{tempPassword}</Text>
        </Section>
        <Text style={text}>
          Aus Sicherheitsgründen empfehlen wir Dir dringend, das Passwort nach
          dem ersten Login zu ändern.
        </Text>
        <Button style={button} href={loginUrl}>Jetzt anmelden</Button>
        <Text style={footer}>
          Diese E-Mail enthält vertrauliche Daten. Bitte teile sie nicht.
        </Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: AdminCredentialsEmail,
  subject: 'Deine Zugangsdaten',
  displayName: 'Admin: Zugangsdaten',
  previewData: { email: 'user@example.com', tempPassword: 'TempPass123!', loginUrl: 'https://app.example.com/login', siteName: 'Anwalt' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '20px 25px', maxWidth: '560px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#000000', margin: '0 0 20px' }
const text = { fontSize: '14px', color: '#55575d', lineHeight: '1.5', margin: '0 0 16px' }
const box = { backgroundColor: '#f5f5f5', borderRadius: '8px', padding: '16px 20px', margin: '20px 0' }
const label = { fontSize: '11px', textTransform: 'uppercase' as const, color: '#999', margin: '8px 0 2px', letterSpacing: '0.5px' }
const value = { fontSize: '15px', color: '#000', fontFamily: 'monospace', margin: '0 0 8px' }
const button = { backgroundColor: '#000000', color: '#ffffff', fontSize: '14px', borderRadius: '8px', padding: '12px 20px', textDecoration: 'none', display: 'inline-block' as const }
const footer = { fontSize: '12px', color: '#999999', margin: '24px 0 0' }
