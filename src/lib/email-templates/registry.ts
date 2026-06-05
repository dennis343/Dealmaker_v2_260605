import type { ComponentType } from 'react'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  to?: string
}

import { template as notification } from './notification'
import { template as adminCredentials } from './admin-credentials'

export const TEMPLATES: Record<string, TemplateEntry> = {
  notification,
  'admin-credentials': adminCredentials,
}
