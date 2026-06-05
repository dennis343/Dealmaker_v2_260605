export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_model_pricing: {
        Row: {
          id: string
          input_per_1m: number
          model: string
          output_per_1m: number
          provider: string
          updated_at: string
        }
        Insert: {
          id?: string
          input_per_1m: number
          model: string
          output_per_1m: number
          provider: string
          updated_at?: string
        }
        Update: {
          id?: string
          input_per_1m?: number
          model?: string
          output_per_1m?: number
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_usage_log: {
        Row: {
          ai_mode: string
          cost_usd: number
          created_at: string
          error_code: string | null
          id: string
          input_tokens: number
          key_source: string
          model: string
          module_key: string
          organization_id: string
          output_tokens: number
          provider: string
          session_id: string | null
          user_id: string | null
        }
        Insert: {
          ai_mode: string
          cost_usd?: number
          created_at?: string
          error_code?: string | null
          id?: string
          input_tokens?: number
          key_source: string
          model: string
          module_key: string
          organization_id: string
          output_tokens?: number
          provider: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          ai_mode?: string
          cost_usd?: number
          created_at?: string
          error_code?: string | null
          id?: string
          input_tokens?: number
          key_source?: string
          model?: string
          module_key?: string
          organization_id?: string
          output_tokens?: number
          provider?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_alerts: {
        Row: {
          created_at: string
          id: string
          kind: string
          message: string
          organization_id: string
          payload: Json | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          message: string
          organization_id: string
          payload?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          message?: string
          organization_id?: string
          payload?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_alerts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_api_keys: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          key_name: string
          key_value_encrypted: string | null
          organization_id: string
          platform: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          key_name: string
          key_value_encrypted?: string | null
          organization_id: string
          platform: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          key_name?: string
          key_value_encrypted?: string | null
          organization_id?: string
          platform?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_ga4_event_queue: {
        Row: {
          attempts: number
          client_id: string | null
          created_at: string
          currency: string | null
          deal_id: string | null
          error_message: string | null
          event_params: Json
          event_value: number | null
          ga4_event_name: string
          gclid: string | null
          id: string
          last_attempt_at: string | null
          next_retry_at: string | null
          organization_id: string
          status: string
          test_mode: boolean
        }
        Insert: {
          attempts?: number
          client_id?: string | null
          created_at?: string
          currency?: string | null
          deal_id?: string | null
          error_message?: string | null
          event_params?: Json
          event_value?: number | null
          ga4_event_name: string
          gclid?: string | null
          id?: string
          last_attempt_at?: string | null
          next_retry_at?: string | null
          organization_id: string
          status?: string
          test_mode?: boolean
        }
        Update: {
          attempts?: number
          client_id?: string | null
          created_at?: string
          currency?: string | null
          deal_id?: string | null
          error_message?: string | null
          event_params?: Json
          event_value?: number | null
          ga4_event_name?: string
          gclid?: string | null
          id?: string
          last_attempt_at?: string | null
          next_retry_at?: string | null
          organization_id?: string
          status?: string
          test_mode?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "analytics_ga4_event_queue_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_ga4_event_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_ga4_settings: {
        Row: {
          created_at: string
          enabled: boolean
          max_attempts: number
          organization_id: string
          property_id: string | null
          retry_backoff_seconds: number[]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          max_attempts?: number
          organization_id: string
          property_id?: string | null
          retry_backoff_seconds?: number[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          max_attempts?: number
          organization_id?: string
          property_id?: string | null
          retry_backoff_seconds?: number[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_ga4_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_ga4_stage_mapping: {
        Row: {
          created_at: string
          currency: string | null
          custom_event_name: string | null
          ga4_event_name: string
          id: string
          organization_id: string
          pipeline_id: string | null
          send_to_ga4: boolean
          send_to_gads: boolean
          stage_id: string
          updated_at: string
          value_field: string | null
        }
        Insert: {
          created_at?: string
          currency?: string | null
          custom_event_name?: string | null
          ga4_event_name: string
          id?: string
          organization_id: string
          pipeline_id?: string | null
          send_to_ga4?: boolean
          send_to_gads?: boolean
          stage_id: string
          updated_at?: string
          value_field?: string | null
        }
        Update: {
          created_at?: string
          currency?: string | null
          custom_event_name?: string | null
          ga4_event_name?: string
          id?: string
          organization_id?: string
          pipeline_id?: string | null
          send_to_ga4?: boolean
          send_to_gads?: boolean
          stage_id?: string
          updated_at?: string
          value_field?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_ga4_stage_mapping_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_ga4_stage_mapping_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_ga4_stage_mapping_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_google_conversion_queue: {
        Row: {
          conversion_name: string
          conversion_time: string
          conversion_value: number | null
          created_at: string
          deal_id: string | null
          error_message: string | null
          gbraid: string | null
          gclid: string | null
          id: string
          organization_id: string
          status: string
          uploaded_at: string | null
          wbraid: string | null
        }
        Insert: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          error_message?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          organization_id: string
          status?: string
          uploaded_at?: string | null
          wbraid?: string | null
        }
        Update: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          error_message?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          organization_id?: string
          status?: string
          uploaded_at?: string | null
          wbraid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_google_conversion_queue_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_google_conversion_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_lead_touchpoints: {
        Row: {
          contact_id: string | null
          created_at: string
          deal_id: string | null
          device_type: string | null
          fbc: string | null
          fbclid: string | null
          fbp: string | null
          funnel_stage: string
          ga_client_id: string | null
          gbraid: string | null
          gclid: string | null
          id: string
          landing_page: string | null
          li_fat_id: string | null
          msclkid: string | null
          occurred_at: string
          organization_id: string
          referrer: string | null
          stage_updated_at: string | null
          ttclid: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_creative_format: string | null
          utm_id: string | null
          utm_marketing_tactic: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_source_platform: string | null
          utm_term: string | null
          wbraid: string | null
        }
        Insert: {
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          device_type?: string | null
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          funnel_stage?: string
          ga_client_id?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          li_fat_id?: string | null
          msclkid?: string | null
          occurred_at?: string
          organization_id: string
          referrer?: string | null
          stage_updated_at?: string | null
          ttclid?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_creative_format?: string | null
          utm_id?: string | null
          utm_marketing_tactic?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_source_platform?: string | null
          utm_term?: string | null
          wbraid?: string | null
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          device_type?: string | null
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          funnel_stage?: string
          ga_client_id?: string | null
          gbraid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          li_fat_id?: string | null
          msclkid?: string | null
          occurred_at?: string
          organization_id?: string
          referrer?: string | null
          stage_updated_at?: string | null
          ttclid?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_creative_format?: string | null
          utm_id?: string | null
          utm_marketing_tactic?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_source_platform?: string | null
          utm_term?: string | null
          wbraid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_lead_touchpoints_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_lead_touchpoints_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_lead_touchpoints_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_linkedin_conversion_queue: {
        Row: {
          conversion_name: string
          conversion_time: string
          conversion_value: number | null
          created_at: string
          deal_id: string | null
          email_sha256: string | null
          error_message: string | null
          id: string
          li_fat_id: string | null
          organization_id: string
          status: string
          uploaded_at: string | null
        }
        Insert: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          id?: string
          li_fat_id?: string | null
          organization_id: string
          status?: string
          uploaded_at?: string | null
        }
        Update: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          id?: string
          li_fat_id?: string | null
          organization_id?: string
          status?: string
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_linkedin_conversion_queue_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_linkedin_conversion_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_manual_spend: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          organization_id: string
          period: string
          spend_eur: number
          updated_at: string
          utm_campaign: string | null
          utm_source: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          period: string
          spend_eur: number
          updated_at?: string
          utm_campaign?: string | null
          utm_source: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          period?: string
          spend_eur?: number
          updated_at?: string
          utm_campaign?: string | null
          utm_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "analytics_manual_spend_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_meta_conversion_queue: {
        Row: {
          conversion_name: string
          conversion_time: string
          conversion_value: number | null
          created_at: string
          deal_id: string | null
          email_sha256: string | null
          error_message: string | null
          fbc: string | null
          fbclid: string | null
          fbp: string | null
          id: string
          organization_id: string
          phone_sha256: string | null
          status: string
          uploaded_at: string | null
        }
        Insert: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          id?: string
          organization_id: string
          phone_sha256?: string | null
          status?: string
          uploaded_at?: string | null
        }
        Update: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          fbc?: string | null
          fbclid?: string | null
          fbp?: string | null
          id?: string
          organization_id?: string
          phone_sha256?: string | null
          status?: string
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_meta_conversion_queue_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_meta_conversion_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_tiktok_conversion_queue: {
        Row: {
          conversion_name: string
          conversion_time: string
          conversion_value: number | null
          created_at: string
          deal_id: string | null
          email_sha256: string | null
          error_message: string | null
          id: string
          organization_id: string
          phone_sha256: string | null
          status: string
          ttclid: string | null
          uploaded_at: string | null
        }
        Insert: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          id?: string
          organization_id: string
          phone_sha256?: string | null
          status?: string
          ttclid?: string | null
          uploaded_at?: string | null
        }
        Update: {
          conversion_name?: string
          conversion_time?: string
          conversion_value?: number | null
          created_at?: string
          deal_id?: string | null
          email_sha256?: string | null
          error_message?: string | null
          id?: string
          organization_id?: string
          phone_sha256?: string | null
          status?: string
          ttclid?: string | null
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_tiktok_conversion_queue_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_tiktok_conversion_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_webhook_log: {
        Row: {
          deal_id: string | null
          error_msg: string | null
          id: string
          ip_address: unknown
          note: string | null
          organization_id: string | null
          payload_type: string | null
          raw_payload: Json | null
          received_at: string
          status: string | null
          unmapped_fields: Json | null
        }
        Insert: {
          deal_id?: string | null
          error_msg?: string | null
          id?: string
          ip_address?: unknown
          note?: string | null
          organization_id?: string | null
          payload_type?: string | null
          raw_payload?: Json | null
          received_at?: string
          status?: string | null
          unmapped_fields?: Json | null
        }
        Update: {
          deal_id?: string | null
          error_msg?: string | null
          id?: string
          ip_address?: unknown
          note?: string | null
          organization_id?: string | null
          payload_type?: string | null
          raw_payload?: Json | null
          received_at?: string
          status?: string | null
          unmapped_fields?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_webhook_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_clients: {
        Row: {
          allowed_ips: Json | null
          api_key_hash: string
          api_key_prefix: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          last_used_at: string | null
          name: string
          organization_id: string
          rate_limit_per_minute: number
          revoked_at: string | null
          scopes: Json
          updated_at: string
        }
        Insert: {
          allowed_ips?: Json | null
          api_key_hash: string
          api_key_prefix?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_used_at?: string | null
          name: string
          organization_id: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          scopes?: Json
          updated_at?: string
        }
        Update: {
          allowed_ips?: Json | null
          api_key_hash?: string
          api_key_prefix?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_used_at?: string | null
          name?: string
          organization_id?: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          scopes?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_clients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_key_audit_log: {
        Row: {
          api_client_id: string | null
          created_at: string
          event: string
          id: string
          ip_address: string | null
          metadata: Json
          organization_id: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          api_client_id?: string | null
          created_at?: string
          event: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          api_client_id?: string | null
          created_at?: string
          event?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_key_audit_log_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_key_audit_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_rate_limits: {
        Row: {
          api_client_id: string
          created_at: string
          id: string
          request_count: number
          window_start: string
        }
        Insert: {
          api_client_id: string
          created_at?: string
          id?: string
          request_count?: number
          window_start: string
        }
        Update: {
          api_client_id?: string
          created_at?: string
          id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      api_requests: {
        Row: {
          api_client_id: string | null
          created_at: string
          direction: Database["public"]["Enums"]["api_direction"]
          duration_ms: number | null
          endpoint: string | null
          error_message: string | null
          id: string
          method: string | null
          organization_id: string | null
          request_headers_sanitized: Json | null
          request_payload_sanitized: Json | null
          response_payload_sanitized: Json | null
          source_ip: unknown
          status_code: number | null
          success: boolean | null
        }
        Insert: {
          api_client_id?: string | null
          created_at?: string
          direction: Database["public"]["Enums"]["api_direction"]
          duration_ms?: number | null
          endpoint?: string | null
          error_message?: string | null
          id?: string
          method?: string | null
          organization_id?: string | null
          request_headers_sanitized?: Json | null
          request_payload_sanitized?: Json | null
          response_payload_sanitized?: Json | null
          source_ip?: unknown
          status_code?: number | null
          success?: boolean | null
        }
        Update: {
          api_client_id?: string | null
          created_at?: string
          direction?: Database["public"]["Enums"]["api_direction"]
          duration_ms?: number | null
          endpoint?: string | null
          error_message?: string | null
          id?: string
          method?: string | null
          organization_id?: string | null
          request_headers_sanitized?: Json | null
          request_payload_sanitized?: Json | null
          response_payload_sanitized?: Json | null
          source_ip?: unknown
          status_code?: number | null
          success?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "api_requests_api_client_id_fkey"
            columns: ["api_client_id"]
            isOneToOne: false
            referencedRelation: "api_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      app_versions: {
        Row: {
          created_at: string
          created_by: string | null
          headline: string | null
          id: string
          intro: string | null
          released_at: string
          summary: string
          version: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          headline?: string | null
          id?: string
          intro?: string | null
          released_at?: string
          summary: string
          version: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          headline?: string | null
          id?: string
          intro?: string | null
          released_at?: string
          summary?: string
          version?: string
        }
        Relationships: []
      }
      assigned_drill_plans: {
        Row: {
          assigned_by: string
          assigned_to: string
          completed_at: string | null
          created_at: string
          id: string
          note: string | null
          organization_id: string
          potentiale: Json
          seed_ids: string[]
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          assigned_by: string
          assigned_to: string
          completed_at?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          potentiale?: Json
          seed_ids?: string[]
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string
          assigned_to?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          potentiale?: Json
          seed_ids?: string[]
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          new_values: Json | null
          old_values: Json | null
          organization_id: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_executions: {
        Row: {
          automation_id: string
          created_at: string
          deal_id: string
          details: Json | null
          email_status: string | null
          error_message: string | null
          executed_at: string | null
          id: string
          organization_id: string
          stage_id: string | null
          status: string
          task_status: string | null
          timeline_status: string | null
          trigger_type: string
          triggered_by: string | null
          updated_at: string
          video_status: string | null
          webhook_status: string | null
          whatsapp_status: string | null
        }
        Insert: {
          automation_id: string
          created_at?: string
          deal_id: string
          details?: Json | null
          email_status?: string | null
          error_message?: string | null
          executed_at?: string | null
          id?: string
          organization_id: string
          stage_id?: string | null
          status?: string
          task_status?: string | null
          timeline_status?: string | null
          trigger_type: string
          triggered_by?: string | null
          updated_at?: string
          video_status?: string | null
          webhook_status?: string | null
          whatsapp_status?: string | null
        }
        Update: {
          automation_id?: string
          created_at?: string
          deal_id?: string
          details?: Json | null
          email_status?: string | null
          error_message?: string | null
          executed_at?: string | null
          id?: string
          organization_id?: string
          stage_id?: string | null
          status?: string
          task_status?: string | null
          timeline_status?: string | null
          trigger_type?: string
          triggered_by?: string | null
          updated_at?: string
          video_status?: string | null
          webhook_status?: string | null
          whatsapp_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_executions_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "pipeline_phase_automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_executions_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_executions_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_timeline_events: {
        Row: {
          automation_id: string | null
          created_at: string
          deal_id: string
          description: string | null
          event_type: string
          execution_id: string | null
          id: string
          metadata: Json | null
          organization_id: string
          severity: string
          title: string
        }
        Insert: {
          automation_id?: string | null
          created_at?: string
          deal_id: string
          description?: string | null
          event_type: string
          execution_id?: string | null
          id?: string
          metadata?: Json | null
          organization_id: string
          severity?: string
          title: string
        }
        Update: {
          automation_id?: string | null
          created_at?: string
          deal_id?: string
          description?: string | null
          event_type?: string
          execution_id?: string | null
          id?: string
          metadata?: Json | null
          organization_id?: string
          severity?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_timeline_events_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "pipeline_phase_automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_timeline_events_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_timeline_events_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "automation_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_timeline_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendly_events: {
        Row: {
          calendly_event_uri: string | null
          cancel_canceler_type: string | null
          cancel_reason: string | null
          case_id: string | null
          contact_id: string | null
          created_at: string
          end_time: string | null
          event_name: string | null
          id: string
          invitee_email: string | null
          invitee_name: string | null
          invitee_uri: string | null
          matched_status:
            | Database["public"]["Enums"]["calendly_match_status"]
            | null
          organization_id: string
          owner_user_id: string | null
          questions_and_answers: Json | null
          raw_payload: Json | null
          start_time: string | null
          status: string | null
          updated_at: string
        }
        Insert: {
          calendly_event_uri?: string | null
          cancel_canceler_type?: string | null
          cancel_reason?: string | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          end_time?: string | null
          event_name?: string | null
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          invitee_uri?: string | null
          matched_status?:
            | Database["public"]["Enums"]["calendly_match_status"]
            | null
          organization_id: string
          owner_user_id?: string | null
          questions_and_answers?: Json | null
          raw_payload?: Json | null
          start_time?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          calendly_event_uri?: string | null
          cancel_canceler_type?: string | null
          cancel_reason?: string | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          end_time?: string | null
          event_name?: string | null
          id?: string
          invitee_email?: string | null
          invitee_name?: string | null
          invitee_uri?: string | null
          matched_status?:
            | Database["public"]["Enums"]["calendly_match_status"]
            | null
          organization_id?: string
          owner_user_id?: string | null
          questions_and_answers?: Json | null
          raw_payload?: Json | null
          start_time?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendly_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendly_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendly_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendly_integrations: {
        Row: {
          auth_method: string
          calendly_organization_uri: string | null
          calendly_scheduling_url: string | null
          calendly_user_email: string | null
          calendly_user_uri: string | null
          created_at: string
          created_by: string | null
          id: string
          is_connected: boolean
          is_org_fallback: boolean
          last_connected_at: string | null
          last_error: string | null
          oauth_access_token_encrypted: string | null
          oauth_client_id: string | null
          oauth_client_secret_encrypted: string | null
          oauth_refresh_token_encrypted: string | null
          oauth_token_expires_at: string | null
          organization_id: string
          personal_access_token_encrypted: string | null
          updated_at: string
          updated_by: string | null
          webhook_events: Json | null
          webhook_scope: string | null
          webhook_signing_key_encrypted: string | null
          webhook_subscription_uri: string | null
        }
        Insert: {
          auth_method?: string
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_connected?: boolean
          is_org_fallback?: boolean
          last_connected_at?: string | null
          last_error?: string | null
          oauth_access_token_encrypted?: string | null
          oauth_client_id?: string | null
          oauth_client_secret_encrypted?: string | null
          oauth_refresh_token_encrypted?: string | null
          oauth_token_expires_at?: string | null
          organization_id: string
          personal_access_token_encrypted?: string | null
          updated_at?: string
          updated_by?: string | null
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_signing_key_encrypted?: string | null
          webhook_subscription_uri?: string | null
        }
        Update: {
          auth_method?: string
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_connected?: boolean
          is_org_fallback?: boolean
          last_connected_at?: string | null
          last_error?: string | null
          oauth_access_token_encrypted?: string | null
          oauth_client_id?: string | null
          oauth_client_secret_encrypted?: string | null
          oauth_refresh_token_encrypted?: string | null
          oauth_token_expires_at?: string | null
          organization_id?: string
          personal_access_token_encrypted?: string | null
          updated_at?: string
          updated_by?: string | null
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_signing_key_encrypted?: string | null
          webhook_subscription_uri?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendly_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      call_activities: {
        Row: {
          appointment_scheduled: boolean | null
          calendly_event_id: string | null
          call_type: Database["public"]["Enums"]["call_type"]
          callback_requested: boolean | null
          case_id: string | null
          contact_id: string | null
          created_at: string
          disqualified: boolean | null
          duration_seconds: number | null
          ended_at: string | null
          gatekeeper_reached: boolean | null
          id: string
          interest_expressed: boolean | null
          next_action_at: string | null
          no_interest: boolean | null
          not_responsible: boolean | null
          note: string | null
          organization_id: string
          relevant_person_reached: boolean | null
          result_label: string | null
          started_at: string
          updated_at: string
          user_id: string | null
          was_reached: boolean | null
          wrong_number: boolean | null
        }
        Insert: {
          appointment_scheduled?: boolean | null
          calendly_event_id?: string | null
          call_type?: Database["public"]["Enums"]["call_type"]
          callback_requested?: boolean | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          disqualified?: boolean | null
          duration_seconds?: number | null
          ended_at?: string | null
          gatekeeper_reached?: boolean | null
          id?: string
          interest_expressed?: boolean | null
          next_action_at?: string | null
          no_interest?: boolean | null
          not_responsible?: boolean | null
          note?: string | null
          organization_id: string
          relevant_person_reached?: boolean | null
          result_label?: string | null
          started_at?: string
          updated_at?: string
          user_id?: string | null
          was_reached?: boolean | null
          wrong_number?: boolean | null
        }
        Update: {
          appointment_scheduled?: boolean | null
          calendly_event_id?: string | null
          call_type?: Database["public"]["Enums"]["call_type"]
          callback_requested?: boolean | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          disqualified?: boolean | null
          duration_seconds?: number | null
          ended_at?: string | null
          gatekeeper_reached?: boolean | null
          id?: string
          interest_expressed?: boolean | null
          next_action_at?: string | null
          no_interest?: boolean | null
          not_responsible?: boolean | null
          note?: string | null
          organization_id?: string
          relevant_person_reached?: boolean | null
          result_label?: string | null
          started_at?: string
          updated_at?: string
          user_id?: string | null
          was_reached?: boolean | null
          wrong_number?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "call_activities_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_activities_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      call_analyses: {
        Row: {
          created_at: string
          crm_suggestions: Json | null
          id: string
          key_points: Json | null
          model_used: string | null
          next_actions: Json | null
          organization_id: string
          recording_id: string
          sentiment: string | null
          summary: string | null
          tags: Json | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          crm_suggestions?: Json | null
          id?: string
          key_points?: Json | null
          model_used?: string | null
          next_actions?: Json | null
          organization_id: string
          recording_id: string
          sentiment?: string | null
          summary?: string | null
          tags?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          crm_suggestions?: Json | null
          id?: string
          key_points?: Json | null
          model_used?: string | null
          next_actions?: Json | null
          organization_id?: string
          recording_id?: string
          sentiment?: string | null
          summary?: string | null
          tags?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_analyses_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: true
            referencedRelation: "call_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      call_block_events: {
        Row: {
          central_api_active: boolean | null
          central_enabled: boolean | null
          central_label: string | null
          central_number: string | null
          created_at: string
          id: string
          organization_id: string
          page_path: string | null
          reason: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          central_api_active?: boolean | null
          central_enabled?: boolean | null
          central_label?: string | null
          central_number?: string | null
          created_at?: string
          id?: string
          organization_id: string
          page_path?: string | null
          reason: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          central_api_active?: boolean | null
          central_enabled?: boolean | null
          central_label?: string | null
          central_number?: string | null
          created_at?: string
          id?: string
          organization_id?: string
          page_path?: string | null
          reason?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_block_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      call_coaching: {
        Row: {
          closing_score: number | null
          coaching_tips: Json | null
          created_at: string
          discovery_score: number | null
          id: string
          manager_notes: string | null
          manager_notes_at: string | null
          manager_notes_by: string | null
          model_used: string | null
          objection_handling_score: number | null
          objections: Json | null
          organization_id: string
          overall_score: number | null
          recording_id: string
          self_assessment: string | null
          strengths: string[] | null
          updated_at: string
          weaknesses: string[] | null
        }
        Insert: {
          closing_score?: number | null
          coaching_tips?: Json | null
          created_at?: string
          discovery_score?: number | null
          id?: string
          manager_notes?: string | null
          manager_notes_at?: string | null
          manager_notes_by?: string | null
          model_used?: string | null
          objection_handling_score?: number | null
          objections?: Json | null
          organization_id: string
          overall_score?: number | null
          recording_id: string
          self_assessment?: string | null
          strengths?: string[] | null
          updated_at?: string
          weaknesses?: string[] | null
        }
        Update: {
          closing_score?: number | null
          coaching_tips?: Json | null
          created_at?: string
          discovery_score?: number | null
          id?: string
          manager_notes?: string | null
          manager_notes_at?: string | null
          manager_notes_by?: string | null
          model_used?: string | null
          objection_handling_score?: number | null
          objections?: Json | null
          organization_id?: string
          overall_score?: number | null
          recording_id?: string
          self_assessment?: string | null
          strengths?: string[] | null
          updated_at?: string
          weaknesses?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "call_coaching_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_coaching_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: true
            referencedRelation: "call_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      call_consents: {
        Row: {
          analysis_allowed: boolean
          announcement_text: string | null
          call_session_id: string | null
          call_type: string | null
          case_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          consent_method: string | null
          consent_text: string | null
          contact_id: string | null
          created_at: string
          granted_at: string
          granted_by_user_id: string
          id: string
          organization_id: string
          recording_allowed: boolean
          revoked_at: string | null
          source: string
        }
        Insert: {
          analysis_allowed?: boolean
          announcement_text?: string | null
          call_session_id?: string | null
          call_type?: string | null
          case_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          consent_method?: string | null
          consent_text?: string | null
          contact_id?: string | null
          created_at?: string
          granted_at?: string
          granted_by_user_id: string
          id?: string
          organization_id: string
          recording_allowed?: boolean
          revoked_at?: string | null
          source?: string
        }
        Update: {
          analysis_allowed?: boolean
          announcement_text?: string | null
          call_session_id?: string | null
          call_type?: string | null
          case_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          consent_method?: string | null
          consent_text?: string | null
          contact_id?: string | null
          created_at?: string
          granted_at?: string
          granted_by_user_id?: string
          id?: string
          organization_id?: string
          recording_allowed?: boolean
          revoked_at?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_consents_call_session_id_fkey"
            columns: ["call_session_id"]
            isOneToOne: false
            referencedRelation: "call_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      call_device_commands: {
        Row: {
          created_at: string
          device_id: string | null
          id: string
          organization_id: string
          payload: Json
          status: string
          target_phone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          id?: string
          organization_id: string
          payload?: Json
          status?: string
          target_phone: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          id?: string
          organization_id?: string
          payload?: Json
          status?: string
          target_phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_device_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "paired_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      call_events: {
        Row: {
          buying_signal: boolean
          coaching_hint: string | null
          created_at: string
          emotion: string | null
          emotion_confidence: number | null
          event_type: string
          id: string
          motivation: string | null
          objection_detected: boolean
          objection_phrase: string | null
          objection_type: string | null
          occurred_at: string
          organization_id: string
          playbook_entry_id: string | null
          rep_feedback: string | null
          session_id: string
          transcript_segment: string | null
          urgency: number | null
        }
        Insert: {
          buying_signal?: boolean
          coaching_hint?: string | null
          created_at?: string
          emotion?: string | null
          emotion_confidence?: number | null
          event_type: string
          id?: string
          motivation?: string | null
          objection_detected?: boolean
          objection_phrase?: string | null
          objection_type?: string | null
          occurred_at?: string
          organization_id: string
          playbook_entry_id?: string | null
          rep_feedback?: string | null
          session_id: string
          transcript_segment?: string | null
          urgency?: number | null
        }
        Update: {
          buying_signal?: boolean
          coaching_hint?: string | null
          created_at?: string
          emotion?: string | null
          emotion_confidence?: number | null
          event_type?: string
          id?: string
          motivation?: string | null
          objection_detected?: boolean
          objection_phrase?: string | null
          objection_type?: string | null
          occurred_at?: string
          organization_id?: string
          playbook_entry_id?: string | null
          rep_feedback?: string | null
          session_id?: string
          transcript_segment?: string | null
          urgency?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "call_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_events_playbook_entry_id_fkey"
            columns: ["playbook_entry_id"]
            isOneToOne: false
            referencedRelation: "playbook_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "call_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      call_recordings: {
        Row: {
          audio_expires_at: string
          call_activity_id: string | null
          case_id: string | null
          consent_id: string | null
          contact_id: string | null
          created_at: string
          duration_seconds: number | null
          ended_at: string | null
          error_message: string | null
          id: string
          mime_type: string | null
          organization_id: string
          size_bytes: number | null
          started_at: string
          status: Database["public"]["Enums"]["recording_status"]
          storage_path: string | null
          transcript_expires_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          audio_expires_at?: string
          call_activity_id?: string | null
          case_id?: string | null
          consent_id?: string | null
          contact_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          ended_at?: string | null
          error_message?: string | null
          id?: string
          mime_type?: string | null
          organization_id: string
          size_bytes?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["recording_status"]
          storage_path?: string | null
          transcript_expires_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_expires_at?: string
          call_activity_id?: string | null
          case_id?: string | null
          consent_id?: string | null
          contact_id?: string | null
          created_at?: string
          duration_seconds?: number | null
          ended_at?: string | null
          error_message?: string | null
          id?: string
          mime_type?: string | null
          organization_id?: string
          size_bytes?: number | null
          started_at?: string
          status?: Database["public"]["Enums"]["recording_status"]
          storage_path?: string | null
          transcript_expires_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_recordings_consent_id_fkey"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "call_consents"
            referencedColumns: ["id"]
          },
        ]
      }
      call_script_assignments: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          role_id: string | null
          script_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          role_id?: string | null
          script_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          role_id?: string | null
          script_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_script_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_assignments_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_assignments_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
        ]
      }
      call_script_coach_tip_events: {
        Row: {
          case_id: string | null
          created_at: string
          dismissed_at: string | null
          feedback: string | null
          feedback_at: string | null
          id: string
          kind: string
          organization_id: string
          reason: string | null
          script_id: string
          seconds_since_section_entered: number | null
          section_id: string
          section_title: string | null
          shown_at: string
          tip: string
          user_id: string
          version_no: number | null
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          dismissed_at?: string | null
          feedback?: string | null
          feedback_at?: string | null
          id?: string
          kind: string
          organization_id: string
          reason?: string | null
          script_id: string
          seconds_since_section_entered?: number | null
          section_id: string
          section_title?: string | null
          shown_at?: string
          tip: string
          user_id: string
          version_no?: number | null
        }
        Update: {
          case_id?: string | null
          created_at?: string
          dismissed_at?: string | null
          feedback?: string | null
          feedback_at?: string | null
          id?: string
          kind?: string
          organization_id?: string
          reason?: string | null
          script_id?: string
          seconds_since_section_entered?: number | null
          section_id?: string
          section_title?: string | null
          shown_at?: string
          tip?: string
          user_id?: string
          version_no?: number | null
        }
        Relationships: []
      }
      call_script_section_events: {
        Row: {
          case_id: string | null
          confidence: number | null
          created_at: string
          duration_sec: number | null
          entered_at: string
          exited_at: string | null
          id: string
          organization_id: string
          script_id: string | null
          section_id: string
          section_index: number | null
          section_title: string | null
          session_id: string | null
          user_id: string
          version_no: number | null
          was_auto: boolean
        }
        Insert: {
          case_id?: string | null
          confidence?: number | null
          created_at?: string
          duration_sec?: number | null
          entered_at?: string
          exited_at?: string | null
          id?: string
          organization_id: string
          script_id?: string | null
          section_id: string
          section_index?: number | null
          section_title?: string | null
          session_id?: string | null
          user_id: string
          version_no?: number | null
          was_auto?: boolean
        }
        Update: {
          case_id?: string | null
          confidence?: number | null
          created_at?: string
          duration_sec?: number | null
          entered_at?: string
          exited_at?: string | null
          id?: string
          organization_id?: string
          script_id?: string | null
          section_id?: string
          section_index?: number | null
          section_title?: string | null
          session_id?: string | null
          user_id?: string
          version_no?: number | null
          was_auto?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "call_script_section_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_section_events_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_section_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "call_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      call_script_versions: {
        Row: {
          change_note: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          published_at: string | null
          published_by: string | null
          script_id: string
          sections: Json
          status: string
          version_no: number
        }
        Insert: {
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          published_at?: string | null
          published_by?: string | null
          script_id: string
          sections?: Json
          status?: string
          version_no: number
        }
        Update: {
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          published_at?: string | null
          published_by?: string | null
          script_id?: string
          sections?: Json
          status?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "call_script_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_versions_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
        ]
      }
      call_scripts: {
        Row: {
          created_at: string
          created_by: string | null
          current_version_no: number
          description: string | null
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          organization_id: string
          published_version_no: number | null
          script_type: string
          sections: Json
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          current_version_no?: number
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          organization_id: string
          published_version_no?: number | null
          script_type?: string
          sections?: Json
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          current_version_no?: number
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          organization_id?: string
          published_version_no?: number | null
          script_type?: string
          sections?: Json
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_scripts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      call_sessions: {
        Row: {
          analysis: Json | null
          auto_tasks_generated: boolean
          contact_id: string | null
          created_at: string
          deal_id: string | null
          duration_sec: number | null
          ended_at: string | null
          id: string
          is_demo: boolean
          lead_score_delta: number | null
          organization_id: string
          personality_profile: Json
          stall_events: Json
          started_at: string
          status: string
          stream_nonce: string | null
          stream_nonce_used_at: string | null
          transcript: Json
          twilio_call_sid: string | null
          uncertainty_events: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          analysis?: Json | null
          auto_tasks_generated?: boolean
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          duration_sec?: number | null
          ended_at?: string | null
          id?: string
          is_demo?: boolean
          lead_score_delta?: number | null
          organization_id: string
          personality_profile?: Json
          stall_events?: Json
          started_at?: string
          status?: string
          stream_nonce?: string | null
          stream_nonce_used_at?: string | null
          transcript?: Json
          twilio_call_sid?: string | null
          uncertainty_events?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          analysis?: Json | null
          auto_tasks_generated?: boolean
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          duration_sec?: number | null
          ended_at?: string | null
          id?: string
          is_demo?: boolean
          lead_score_delta?: number | null
          organization_id?: string
          personality_profile?: Json
          stall_events?: Json
          started_at?: string
          status?: string
          stream_nonce?: string | null
          stream_nonce_used_at?: string | null
          transcript?: Json
          twilio_call_sid?: string | null
          uncertainty_events?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_sessions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_sessions_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      call_transcripts: {
        Row: {
          created_at: string
          full_text: string | null
          id: string
          language: string | null
          model_used: string | null
          organization_id: string
          recording_id: string
          segments: Json
          speaker_stats: Json | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          full_text?: string | null
          id?: string
          language?: string | null
          model_used?: string | null
          organization_id: string
          recording_id: string
          segments?: Json
          speaker_stats?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_text?: string | null
          id?: string
          language?: string | null
          model_used?: string | null
          organization_id?: string
          recording_id?: string
          segments?: Json
          speaker_stats?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_transcripts_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: true
            referencedRelation: "call_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      changelog_entries: {
        Row: {
          benefit: string | null
          category: Database["public"]["Enums"]["changelog_category"]
          created_at: string
          cta_label: string | null
          description: string | null
          id: string
          link: string | null
          position: number
          title: string
          version_id: string
        }
        Insert: {
          benefit?: string | null
          category: Database["public"]["Enums"]["changelog_category"]
          created_at?: string
          cta_label?: string | null
          description?: string | null
          id?: string
          link?: string | null
          position?: number
          title: string
          version_id: string
        }
        Update: {
          benefit?: string | null
          category?: Database["public"]["Enums"]["changelog_category"]
          created_at?: string
          cta_label?: string | null
          description?: string | null
          id?: string
          link?: string | null
          position?: number
          title?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "changelog_entries_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "app_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      client_error_rate_limits: {
        Row: {
          count: number
          fingerprint: string
          window_start: string
        }
        Insert: {
          count?: number
          fingerprint: string
          window_start: string
        }
        Update: {
          count?: number
          fingerprint?: string
          window_start?: string
        }
        Relationships: []
      }
      client_errors: {
        Row: {
          app_version: string | null
          context: Json
          created_at: string
          error_id: string
          id: string
          message: string
          organization_id: string | null
          scope: string
          severity: string
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          context?: Json
          created_at?: string
          error_id: string
          id?: string
          message: string
          organization_id?: string | null
          scope: string
          severity?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          context?: Json
          created_at?: string
          error_id?: string
          id?: string
          message?: string
          organization_id?: string | null
          scope?: string
          severity?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_errors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      company_context_crawl_logs: {
        Row: {
          context_chars: number | null
          created_at: string
          duration_ms: number | null
          error: string | null
          final_url: string | null
          id: string
          ok: boolean
          organization_id: string
          requested_url: string
          status_code: number | null
          user_id: string | null
        }
        Insert: {
          context_chars?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          final_url?: string | null
          id?: string
          ok?: boolean
          organization_id: string
          requested_url: string
          status_code?: number | null
          user_id?: string | null
        }
        Update: {
          context_chars?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          final_url?: string | null
          id?: string
          ok?: boolean
          organization_id?: string
          requested_url?: string
          status_code?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_context_crawl_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          age: number | null
          age_type: string | null
          city: string | null
          consent_status: string | null
          consent_text: string | null
          consent_timestamp: string | null
          country: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          do_not_contact: boolean
          email: string | null
          email_normalized: string | null
          first_fbclid: string | null
          first_gclid: string | null
          first_landing_page: string | null
          first_name: string | null
          first_referrer: string | null
          first_utm_campaign: string | null
          first_utm_content: string | null
          first_utm_medium: string | null
          first_utm_source: string | null
          first_utm_term: string | null
          full_name: string | null
          id: string
          ip_address: unknown
          is_demo: boolean
          last_name: string | null
          normalized_phone: string | null
          organization_id: string
          phone: string | null
          source_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          age?: number | null
          age_type?: string | null
          city?: string | null
          consent_status?: string | null
          consent_text?: string | null
          consent_timestamp?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          do_not_contact?: boolean
          email?: string | null
          email_normalized?: string | null
          first_fbclid?: string | null
          first_gclid?: string | null
          first_landing_page?: string | null
          first_name?: string | null
          first_referrer?: string | null
          first_utm_campaign?: string | null
          first_utm_content?: string | null
          first_utm_medium?: string | null
          first_utm_source?: string | null
          first_utm_term?: string | null
          full_name?: string | null
          id?: string
          ip_address?: unknown
          is_demo?: boolean
          last_name?: string | null
          normalized_phone?: string | null
          organization_id: string
          phone?: string | null
          source_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          age?: number | null
          age_type?: string | null
          city?: string | null
          consent_status?: string | null
          consent_text?: string | null
          consent_timestamp?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          do_not_contact?: boolean
          email?: string | null
          email_normalized?: string | null
          first_fbclid?: string | null
          first_gclid?: string | null
          first_landing_page?: string | null
          first_name?: string | null
          first_referrer?: string | null
          first_utm_campaign?: string | null
          first_utm_content?: string | null
          first_utm_medium?: string | null
          first_utm_source?: string | null
          first_utm_term?: string | null
          full_name?: string | null
          id?: string
          ip_address?: unknown
          is_demo?: boolean
          last_name?: string | null
          normalized_phone?: string | null
          organization_id?: string
          phone?: string | null
          source_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "lead_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_field_definitions: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          entity: Database["public"]["Enums"]["custom_field_entity"]
          field_key: string
          field_type: Database["public"]["Enums"]["custom_field_type"]
          id: string
          is_active: boolean
          is_required: boolean
          label: string
          options: Json
          organization_id: string
          position: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity?: Database["public"]["Enums"]["custom_field_entity"]
          field_key: string
          field_type?: Database["public"]["Enums"]["custom_field_type"]
          id?: string
          is_active?: boolean
          is_required?: boolean
          label: string
          options?: Json
          organization_id: string
          position?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity?: Database["public"]["Enums"]["custom_field_entity"]
          field_key?: string
          field_type?: Database["public"]["Enums"]["custom_field_type"]
          id?: string
          is_active?: boolean
          is_required?: boolean
          label?: string
          options?: Json
          organization_id?: string
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_definitions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_field_values: {
        Row: {
          created_at: string
          entity: Database["public"]["Enums"]["custom_field_entity"]
          entity_id: string
          field_id: string
          id: string
          organization_id: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          created_at?: string
          entity: Database["public"]["Enums"]["custom_field_entity"]
          entity_id: string
          field_id: string
          id?: string
          organization_id: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          created_at?: string
          entity?: Database["public"]["Enums"]["custom_field_entity"]
          entity_id?: string
          field_id?: string
          id?: string
          organization_id?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_values_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "custom_field_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_field_values_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_payment_installments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          deal_id: string
          due_date: string | null
          id: string
          invoiced_at: string | null
          label: string
          notes: string | null
          organization_id: string
          paid_amount: number | null
          paid_at: string | null
          payment_plan_id: string
          payment_reference: string | null
          position: number
          status: Database["public"]["Enums"]["payment_installment_status"]
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: string
          deal_id: string
          due_date?: string | null
          id?: string
          invoiced_at?: string | null
          label?: string
          notes?: string | null
          organization_id: string
          paid_amount?: number | null
          paid_at?: string | null
          payment_plan_id: string
          payment_reference?: string | null
          position?: number
          status?: Database["public"]["Enums"]["payment_installment_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          deal_id?: string
          due_date?: string | null
          id?: string
          invoiced_at?: string | null
          label?: string
          notes?: string | null
          organization_id?: string
          paid_amount?: number | null
          paid_at?: string | null
          payment_plan_id?: string
          payment_reference?: string | null
          position?: number
          status?: Database["public"]["Enums"]["payment_installment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_payment_installments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_payment_installments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_payment_installments_payment_plan_id_fkey"
            columns: ["payment_plan_id"]
            isOneToOne: false
            referencedRelation: "deal_payment_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_payment_plans: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          deal_id: string
          funding_source: Database["public"]["Enums"]["payment_funding_source"]
          id: string
          notes: string | null
          organization_id: string
          plan_type: Database["public"]["Enums"]["payment_plan_type"]
          status: Database["public"]["Enums"]["payment_plan_status"]
          total_amount: number
          trigger_date: string | null
          trigger_event: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          deal_id: string
          funding_source?: Database["public"]["Enums"]["payment_funding_source"]
          id?: string
          notes?: string | null
          organization_id: string
          plan_type?: Database["public"]["Enums"]["payment_plan_type"]
          status?: Database["public"]["Enums"]["payment_plan_status"]
          total_amount?: number
          trigger_date?: string | null
          trigger_event?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          deal_id?: string
          funding_source?: Database["public"]["Enums"]["payment_funding_source"]
          id?: string
          notes?: string | null
          organization_id?: string
          plan_type?: Database["public"]["Enums"]["payment_plan_type"]
          status?: Database["public"]["Enums"]["payment_plan_status"]
          total_amount?: number
          trigger_date?: string | null
          trigger_event?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_payment_plans_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_payment_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          appointment_count: number
          assigned_closer_id: string | null
          assigned_setter_id: string | null
          auto_tags: Json
          auto_tags_updated_at: string | null
          calendly_event_id: string | null
          calendly_event_start: string | null
          calendly_event_status: string | null
          calendly_owner_user_id: string | null
          call_attempt_count: number
          case_summary: string | null
          company_context: string | null
          company_context_fetched_at: string | null
          company_context_url: string | null
          contact_id: string
          created_at: string
          created_by: string | null
          deal_temperature: string | null
          debt_amount: number | null
          debt_country: string | null
          debt_range: string | null
          deleted_at: string | null
          disqualified_reason: string | null
          form_type: string | null
          free_text: string | null
          id: string
          is_demo: boolean
          last_buying_signals: Json
          last_contact_attempt_at: string | null
          last_objections: Json
          last_successful_contact_at: string | null
          lead_score: number
          lead_score_label: Database["public"]["Enums"]["score_label"] | null
          lead_score_updated_at: string | null
          lead_source_id: string | null
          lead_type: string | null
          lost_at: string | null
          lost_reason: string | null
          newsletter: boolean
          next_action_at: string | null
          no_show_count: number
          occasion: string | null
          organization_id: string
          owner_id: string | null
          person_type: string | null
          pipeline_id: string | null
          qualified: boolean
          reached_count: number
          score_explanation: Json | null
          source_domain: string | null
          source_page: string | null
          stage_id: string | null
          status: Database["public"]["Enums"]["deal_status"]
          subject: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
          urgency_level: Database["public"]["Enums"]["urgency_level"] | null
          urgent: boolean
          won_at: string | null
        }
        Insert: {
          appointment_count?: number
          assigned_closer_id?: string | null
          assigned_setter_id?: string | null
          auto_tags?: Json
          auto_tags_updated_at?: string | null
          calendly_event_id?: string | null
          calendly_event_start?: string | null
          calendly_event_status?: string | null
          calendly_owner_user_id?: string | null
          call_attempt_count?: number
          case_summary?: string | null
          company_context?: string | null
          company_context_fetched_at?: string | null
          company_context_url?: string | null
          contact_id: string
          created_at?: string
          created_by?: string | null
          deal_temperature?: string | null
          debt_amount?: number | null
          debt_country?: string | null
          debt_range?: string | null
          deleted_at?: string | null
          disqualified_reason?: string | null
          form_type?: string | null
          free_text?: string | null
          id?: string
          is_demo?: boolean
          last_buying_signals?: Json
          last_contact_attempt_at?: string | null
          last_objections?: Json
          last_successful_contact_at?: string | null
          lead_score?: number
          lead_score_label?: Database["public"]["Enums"]["score_label"] | null
          lead_score_updated_at?: string | null
          lead_source_id?: string | null
          lead_type?: string | null
          lost_at?: string | null
          lost_reason?: string | null
          newsletter?: boolean
          next_action_at?: string | null
          no_show_count?: number
          occasion?: string | null
          organization_id: string
          owner_id?: string | null
          person_type?: string | null
          pipeline_id?: string | null
          qualified?: boolean
          reached_count?: number
          score_explanation?: Json | null
          source_domain?: string | null
          source_page?: string | null
          stage_id?: string | null
          status?: Database["public"]["Enums"]["deal_status"]
          subject?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          urgency_level?: Database["public"]["Enums"]["urgency_level"] | null
          urgent?: boolean
          won_at?: string | null
        }
        Update: {
          appointment_count?: number
          assigned_closer_id?: string | null
          assigned_setter_id?: string | null
          auto_tags?: Json
          auto_tags_updated_at?: string | null
          calendly_event_id?: string | null
          calendly_event_start?: string | null
          calendly_event_status?: string | null
          calendly_owner_user_id?: string | null
          call_attempt_count?: number
          case_summary?: string | null
          company_context?: string | null
          company_context_fetched_at?: string | null
          company_context_url?: string | null
          contact_id?: string
          created_at?: string
          created_by?: string | null
          deal_temperature?: string | null
          debt_amount?: number | null
          debt_country?: string | null
          debt_range?: string | null
          deleted_at?: string | null
          disqualified_reason?: string | null
          form_type?: string | null
          free_text?: string | null
          id?: string
          is_demo?: boolean
          last_buying_signals?: Json
          last_contact_attempt_at?: string | null
          last_objections?: Json
          last_successful_contact_at?: string | null
          lead_score?: number
          lead_score_label?: Database["public"]["Enums"]["score_label"] | null
          lead_score_updated_at?: string | null
          lead_source_id?: string | null
          lead_type?: string | null
          lost_at?: string | null
          lost_reason?: string | null
          newsletter?: boolean
          next_action_at?: string | null
          no_show_count?: number
          occasion?: string | null
          organization_id?: string
          owner_id?: string | null
          person_type?: string | null
          pipeline_id?: string | null
          qualified?: boolean
          reached_count?: number
          score_explanation?: Json | null
          source_domain?: string | null
          source_page?: string | null
          stage_id?: string | null
          status?: Database["public"]["Enums"]["deal_status"]
          subject?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
          urgency_level?: Database["public"]["Enums"]["urgency_level"] | null
          urgent?: boolean
          won_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deals_assigned_closer_id_fkey"
            columns: ["assigned_closer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_assigned_setter_id_fkey"
            columns: ["assigned_setter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_lead_source_id_fkey"
            columns: ["lead_source_id"]
            isOneToOne: false
            referencedRelation: "lead_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_sales_inquiries: {
        Row: {
          company: string | null
          contact_name: string
          created_at: string
          email: string
          id: string
          message: string | null
          organization_id: string | null
          phone: string | null
          status: string
          user_id: string | null
        }
        Insert: {
          company?: string | null
          contact_name: string
          created_at?: string
          email: string
          id?: string
          message?: string | null
          organization_id?: string | null
          phone?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          company?: string | null
          contact_name?: string
          created_at?: string
          email?: string
          id?: string
          message?: string | null
          organization_id?: string | null
          phone?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_sales_inquiries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      device_pairing_sessions: {
        Row: {
          completed_at: string | null
          completed_device_id: string | null
          created_at: string
          created_by: string
          device_label: string | null
          expires_at: string
          id: string
          manual_code_hash: string | null
          organization_id: string
          pairing_token_hash: string
          status: string
          target_user_id: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          completed_device_id?: string | null
          created_at?: string
          created_by: string
          device_label?: string | null
          expires_at: string
          id?: string
          manual_code_hash?: string | null
          organization_id: string
          pairing_token_hash: string
          status?: string
          target_user_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_device_id?: string | null
          created_at?: string
          created_by?: string
          device_label?: string | null
          expires_at?: string
          id?: string
          manual_code_hash?: string | null
          organization_id?: string
          pairing_token_hash?: string
          status?: string
          target_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      device_pairing_tokens: {
        Row: {
          consumed_at: string | null
          consumed_device_id: string | null
          created_at: string
          device_name_hint: string | null
          expires_at: string
          id: string
          organization_id: string
          token_hash: string
          user_id: string
        }
        Insert: {
          consumed_at?: string | null
          consumed_device_id?: string | null
          created_at?: string
          device_name_hint?: string | null
          expires_at: string
          id?: string
          organization_id: string
          token_hash: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          consumed_device_id?: string | null
          created_at?: string
          device_name_hint?: string | null
          expires_at?: string
          id?: string
          organization_id?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_pairing_tokens_consumed_device_id_fkey"
            columns: ["consumed_device_id"]
            isOneToOne: false
            referencedRelation: "user_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      drill_attempts: {
        Row: {
          created_at: string
          id: string
          improvements: string[]
          next_step_tip: string | null
          objection_id: string
          organization_id: string
          score: number
          strengths: string[]
          transcript: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          improvements?: string[]
          next_step_tip?: string | null
          objection_id: string
          organization_id: string
          score: number
          strengths?: string[]
          transcript: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          improvements?: string[]
          next_step_tip?: string | null
          objection_id?: string
          organization_id?: string
          score?: number
          strengths?: string[]
          transcript?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drill_attempts_objection_id_fkey"
            columns: ["objection_id"]
            isOneToOne: false
            referencedRelation: "objection_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drill_attempts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      dsgvo_consent_log: {
        Row: {
          consent_type: string
          created_at: string
          evidence: Json | null
          granted: boolean
          id: string
          organization_id: string
          recorded_at: string
          recorded_by: string | null
          source: string | null
          subject_email: string | null
          subject_id: string | null
          subject_type: string
        }
        Insert: {
          consent_type: string
          created_at?: string
          evidence?: Json | null
          granted: boolean
          id?: string
          organization_id: string
          recorded_at?: string
          recorded_by?: string | null
          source?: string | null
          subject_email?: string | null
          subject_id?: string | null
          subject_type: string
        }
        Update: {
          consent_type?: string
          created_at?: string
          evidence?: Json | null
          granted?: boolean
          id?: string
          organization_id?: string
          recorded_at?: string
          recorded_by?: string | null
          source?: string | null
          subject_email?: string | null
          subject_id?: string | null
          subject_type?: string
        }
        Relationships: []
      }
      dsgvo_requests: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          created_at: string
          due_at: string | null
          export_payload: Json | null
          id: string
          notes: string | null
          organization_id: string
          rejection_reason: string | null
          request_type: string
          requested_at: string
          requested_by: string | null
          status: string
          subject_email: string | null
          subject_id: string | null
          subject_type: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          due_at?: string | null
          export_payload?: Json | null
          id?: string
          notes?: string | null
          organization_id: string
          rejection_reason?: string | null
          request_type: string
          requested_at?: string
          requested_by?: string | null
          status?: string
          subject_email?: string | null
          subject_id?: string | null
          subject_type: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          due_at?: string | null
          export_payload?: Json | null
          id?: string
          notes?: string | null
          organization_id?: string
          rejection_reason?: string | null
          request_type?: string
          requested_at?: string
          requested_by?: string | null
          status?: string
          subject_email?: string | null
          subject_id?: string | null
          subject_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      dsgvo_retention_policies: {
        Row: {
          auto_delete: boolean
          created_at: string
          entity: string
          id: string
          notes: string | null
          organization_id: string
          retention_days: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          auto_delete?: boolean
          created_at?: string
          entity: string
          id?: string
          notes?: string | null
          organization_id: string
          retention_days: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_delete?: boolean
          created_at?: string
          entity?: string
          id?: string
          notes?: string | null
          organization_id?: string
          retention_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      email_messages: {
        Row: {
          created_at: string
          external_uid: string | null
          from_email: string | null
          from_name: string | null
          id: string
          matched: boolean
          matched_contact_id: string | null
          matched_deal_id: string | null
          message_id: string | null
          organization_id: string
          received_at: string | null
          snippet: string | null
          subject: string | null
          sync_run_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          external_uid?: string | null
          from_email?: string | null
          from_name?: string | null
          id?: string
          matched?: boolean
          matched_contact_id?: string | null
          matched_deal_id?: string | null
          message_id?: string | null
          organization_id: string
          received_at?: string | null
          snippet?: string | null
          subject?: string | null
          sync_run_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          external_uid?: string | null
          from_email?: string | null
          from_name?: string | null
          id?: string
          matched?: boolean
          matched_contact_id?: string | null
          matched_deal_id?: string | null
          message_id?: string | null
          organization_id?: string
          received_at?: string | null
          snippet?: string | null
          subject?: string | null
          sync_run_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_messages_sync_run_id_fkey"
            columns: ["sync_run_id"]
            isOneToOne: false
            referencedRelation: "email_sync_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_sync_runs: {
        Row: {
          error_message: string | null
          finished_at: string | null
          id: string
          matched_count: number
          organization_id: string
          processed_count: number
          started_at: string
          status: string
          trigger: string
          user_id: string
        }
        Insert: {
          error_message?: string | null
          finished_at?: string | null
          id?: string
          matched_count?: number
          organization_id: string
          processed_count?: number
          started_at?: string
          status?: string
          trigger?: string
          user_id: string
        }
        Update: {
          error_message?: string | null
          finished_at?: string | null
          id?: string
          matched_count?: number
          organization_id?: string
          processed_count?: number
          started_at?: string
          status?: string
          trigger?: string
          user_id?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body_template: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          subject_template: string
          updated_at: string
        }
        Insert: {
          body_template: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          subject_template: string
          updated_at?: string
        }
        Update: {
          body_template?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          subject_template?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      feedback_attachments: {
        Row: {
          created_at: string
          feedback_id: string
          id: string
          is_screenshot: boolean | null
          mime_type: string | null
          original_filename: string | null
          size_bytes: number | null
          storage_path: string
          uploader_id: string
        }
        Insert: {
          created_at?: string
          feedback_id: string
          id?: string
          is_screenshot?: boolean | null
          mime_type?: string | null
          original_filename?: string | null
          size_bytes?: number | null
          storage_path: string
          uploader_id: string
        }
        Update: {
          created_at?: string
          feedback_id?: string
          id?: string
          is_screenshot?: boolean | null
          mime_type?: string | null
          original_filename?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploader_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_attachments_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback_items"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_items: {
        Row: {
          admin_response: string | null
          created_at: string
          description: string
          id: string
          organization_id: string | null
          page_url: string | null
          recent_errors: Json | null
          reporter_id: string
          severity: string
          status: string
          title: string
          type: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          admin_response?: string | null
          created_at?: string
          description: string
          id?: string
          organization_id?: string | null
          page_url?: string | null
          recent_errors?: Json | null
          reporter_id: string
          severity?: string
          status?: string
          title: string
          type: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_response?: string | null
          created_at?: string
          description?: string
          id?: string
          organization_id?: string | null
          page_url?: string | null
          recent_errors?: Json | null
          reporter_id?: string
          severity?: string
          status?: string
          title?: string
          type?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      fonio_agent_configs: {
        Row: {
          auto_trigger_on_new_lead: boolean
          created_at: string
          fonio_agent_id: string | null
          greeting_script: string | null
          id: string
          is_active: boolean
          language: string | null
          organization_id: string
          phone_number: string | null
          qualification_questions: Json
          updated_at: string
          use_inbound: boolean
          use_outbound: boolean
          use_voicemail: boolean
          voice: string | null
          voicemail_audio_url: string | null
          voicemail_message: string | null
          webhook_url: string | null
        }
        Insert: {
          auto_trigger_on_new_lead?: boolean
          created_at?: string
          fonio_agent_id?: string | null
          greeting_script?: string | null
          id?: string
          is_active?: boolean
          language?: string | null
          organization_id: string
          phone_number?: string | null
          qualification_questions?: Json
          updated_at?: string
          use_inbound?: boolean
          use_outbound?: boolean
          use_voicemail?: boolean
          voice?: string | null
          voicemail_audio_url?: string | null
          voicemail_message?: string | null
          webhook_url?: string | null
        }
        Update: {
          auto_trigger_on_new_lead?: boolean
          created_at?: string
          fonio_agent_id?: string | null
          greeting_script?: string | null
          id?: string
          is_active?: boolean
          language?: string | null
          organization_id?: string
          phone_number?: string | null
          qualification_questions?: Json
          updated_at?: string
          use_inbound?: boolean
          use_outbound?: boolean
          use_voicemail?: boolean
          voice?: string | null
          voicemail_audio_url?: string | null
          voicemail_message?: string | null
          webhook_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fonio_agent_configs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      fonio_call_logs: {
        Row: {
          audio_url: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          direction: string
          duration_seconds: number | null
          ended_at: string | null
          external_call_id: string | null
          from_number: string | null
          id: string
          is_voicemail: boolean
          organization_id: string
          raw_payload: Json | null
          started_at: string | null
          status: string
          summary: string | null
          to_number: string | null
          transcript: string | null
          updated_at: string
        }
        Insert: {
          audio_url?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          direction: string
          duration_seconds?: number | null
          ended_at?: string | null
          external_call_id?: string | null
          from_number?: string | null
          id?: string
          is_voicemail?: boolean
          organization_id: string
          raw_payload?: Json | null
          started_at?: string | null
          status?: string
          summary?: string | null
          to_number?: string | null
          transcript?: string | null
          updated_at?: string
        }
        Update: {
          audio_url?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          direction?: string
          duration_seconds?: number | null
          ended_at?: string | null
          external_call_id?: string | null
          from_number?: string | null
          id?: string
          is_voicemail?: boolean
          organization_id?: string
          raw_payload?: Json | null
          started_at?: string | null
          status?: string
          summary?: string | null
          to_number?: string | null
          transcript?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fonio_call_logs_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fonio_call_logs_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fonio_call_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_field_suggestions: {
        Row: {
          created_at: string
          created_by: string | null
          entity: Database["public"]["Enums"]["import_entity"]
          id: string
          organization_id: string
          sample_values: Json
          source_header: string
          status: string
          suggested_key: string | null
          suggested_label: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entity: Database["public"]["Enums"]["import_entity"]
          id?: string
          organization_id: string
          sample_values?: Json
          source_header: string
          status?: string
          suggested_key?: string | null
          suggested_label?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity?: Database["public"]["Enums"]["import_entity"]
          id?: string
          organization_id?: string
          sample_values?: Json
          source_header?: string
          status?: string
          suggested_key?: string | null
          suggested_label?: string | null
        }
        Relationships: []
      }
      import_job_rows: {
        Row: {
          action: string | null
          created_at: string
          error: string | null
          id: string
          job_id: string
          organization_id: string
          resolved_row: Json | null
          row_index: number
          source_row: Json
          target_id: string | null
        }
        Insert: {
          action?: string | null
          created_at?: string
          error?: string | null
          id?: string
          job_id: string
          organization_id: string
          resolved_row?: Json | null
          row_index: number
          source_row: Json
          target_id?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string
          organization_id?: string
          resolved_row?: Json | null
          row_index?: number
          source_row?: Json
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_job_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      import_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          dedupe: Json
          entity: Database["public"]["Enums"]["import_entity"]
          error_rows: number
          error_summary: Json | null
          headers: Json
          id: string
          inserted_rows: number
          mapping: Json
          organization_id: string
          preview: Json
          processed_rows: number
          rolled_back_at: string | null
          skipped_rows: number
          source_filename: string | null
          source_storage_path: string | null
          status: Database["public"]["Enums"]["import_job_status"]
          total_rows: number
          updated_at: string
          updated_rows: number
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dedupe?: Json
          entity: Database["public"]["Enums"]["import_entity"]
          error_rows?: number
          error_summary?: Json | null
          headers?: Json
          id?: string
          inserted_rows?: number
          mapping?: Json
          organization_id: string
          preview?: Json
          processed_rows?: number
          rolled_back_at?: string | null
          skipped_rows?: number
          source_filename?: string | null
          source_storage_path?: string | null
          status?: Database["public"]["Enums"]["import_job_status"]
          total_rows?: number
          updated_at?: string
          updated_rows?: number
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dedupe?: Json
          entity?: Database["public"]["Enums"]["import_entity"]
          error_rows?: number
          error_summary?: Json | null
          headers?: Json
          id?: string
          inserted_rows?: number
          mapping?: Json
          organization_id?: string
          preview?: Json
          processed_rows?: number
          rolled_back_at?: string | null
          skipped_rows?: number
          source_filename?: string | null
          source_storage_path?: string | null
          status?: Database["public"]["Enums"]["import_job_status"]
          total_rows?: number
          updated_at?: string
          updated_rows?: number
        }
        Relationships: []
      }
      import_templates: {
        Row: {
          created_at: string
          created_by: string | null
          dedupe: Json
          entity: Database["public"]["Enums"]["import_entity"]
          id: string
          mapping: Json
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dedupe?: Json
          entity: Database["public"]["Enums"]["import_entity"]
          id?: string
          mapping?: Json
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dedupe?: Json
          entity?: Database["public"]["Enums"]["import_entity"]
          id?: string
          mapping?: Json
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      instance_onboarding: {
        Row: {
          answer: Json | null
          answered_at: string | null
          id: string
          organization_id: string
          question_key: string
          step: number
        }
        Insert: {
          answer?: Json | null
          answered_at?: string | null
          id?: string
          organization_id: string
          question_key: string
          step?: number
        }
        Update: {
          answer?: Json | null
          answered_at?: string | null
          id?: string
          organization_id?: string
          question_key?: string
          step?: number
        }
        Relationships: [
          {
            foreignKeyName: "instance_onboarding_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_suggestions: {
        Row: {
          context_excerpt: string | null
          created_at: string
          id: string
          objection_phrase: string | null
          objection_type: string | null
          organization_id: string
          rejection_reason: string | null
          responses: Json
          reviewed_at: string | null
          reviewed_by: string | null
          session_id: string | null
          status: string
          suggested_by_type: string
          suggested_by_user: string | null
          target_playbook_id: string | null
          trigger_phrases: string[]
          updated_at: string
        }
        Insert: {
          context_excerpt?: string | null
          created_at?: string
          id?: string
          objection_phrase?: string | null
          objection_type?: string | null
          organization_id: string
          rejection_reason?: string | null
          responses?: Json
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_id?: string | null
          status?: string
          suggested_by_type: string
          suggested_by_user?: string | null
          target_playbook_id?: string | null
          trigger_phrases?: string[]
          updated_at?: string
        }
        Update: {
          context_excerpt?: string | null
          created_at?: string
          id?: string
          objection_phrase?: string | null
          objection_type?: string | null
          organization_id?: string
          rejection_reason?: string | null
          responses?: Json
          reviewed_at?: string | null
          reviewed_by?: string | null
          session_id?: string | null
          status?: string
          suggested_by_type?: string
          suggested_by_user?: string | null
          target_playbook_id?: string | null
          trigger_phrases?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_suggestions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_suggestions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "call_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_suggestions_target_playbook_id_fkey"
            columns: ["target_playbook_id"]
            isOneToOne: false
            referencedRelation: "playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_sources: {
        Row: {
          created_at: string
          default_assignee_id: string | null
          default_pipeline_id: string | null
          default_stage_id: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          scoring_profile_id: string | null
          type: Database["public"]["Enums"]["lead_source_type"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_assignee_id?: string | null
          default_pipeline_id?: string | null
          default_stage_id?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          scoring_profile_id?: string | null
          type: Database["public"]["Enums"]["lead_source_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_assignee_id?: string | null
          default_pipeline_id?: string | null
          default_stage_id?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          scoring_profile_id?: string | null
          type?: Database["public"]["Enums"]["lead_source_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_sources_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      live_call_intelligence_snapshots: {
        Row: {
          appointment_probability: number | null
          case_id: string | null
          closing_probability: number | null
          confidence: number | null
          conversation_quality_score: number | null
          conversation_stalled: boolean
          created_at: string
          current_risk: string | null
          customer_openness: number | null
          detected_buying_signal: string | null
          detected_objection: string | null
          detected_signals: Json
          explanation: string | null
          id: string
          model_used: string | null
          organization_id: string
          personality_signals: Json
          positive_signal_level: number | null
          proactive_hint: string | null
          recommended_action: string | null
          recording_id: string | null
          resistance_level: number | null
          screen_analyzed: boolean
          screen_coaching_hint: string | null
          screen_content_summary: string | null
          screen_content_type: string | null
          seller_dominance: number | null
          session_key: string
          stall_duration_sec: number | null
          stress_indicator_level: number | null
          suggested_phrase: string | null
          transcript_delta: string | null
          ts_seconds: number
          uncertainty_confidence: number | null
          uncertainty_detected: boolean
          uncertainty_phrase: string | null
          user_id: string
        }
        Insert: {
          appointment_probability?: number | null
          case_id?: string | null
          closing_probability?: number | null
          confidence?: number | null
          conversation_quality_score?: number | null
          conversation_stalled?: boolean
          created_at?: string
          current_risk?: string | null
          customer_openness?: number | null
          detected_buying_signal?: string | null
          detected_objection?: string | null
          detected_signals?: Json
          explanation?: string | null
          id?: string
          model_used?: string | null
          organization_id: string
          personality_signals?: Json
          positive_signal_level?: number | null
          proactive_hint?: string | null
          recommended_action?: string | null
          recording_id?: string | null
          resistance_level?: number | null
          screen_analyzed?: boolean
          screen_coaching_hint?: string | null
          screen_content_summary?: string | null
          screen_content_type?: string | null
          seller_dominance?: number | null
          session_key: string
          stall_duration_sec?: number | null
          stress_indicator_level?: number | null
          suggested_phrase?: string | null
          transcript_delta?: string | null
          ts_seconds?: number
          uncertainty_confidence?: number | null
          uncertainty_detected?: boolean
          uncertainty_phrase?: string | null
          user_id: string
        }
        Update: {
          appointment_probability?: number | null
          case_id?: string | null
          closing_probability?: number | null
          confidence?: number | null
          conversation_quality_score?: number | null
          conversation_stalled?: boolean
          created_at?: string
          current_risk?: string | null
          customer_openness?: number | null
          detected_buying_signal?: string | null
          detected_objection?: string | null
          detected_signals?: Json
          explanation?: string | null
          id?: string
          model_used?: string | null
          organization_id?: string
          personality_signals?: Json
          positive_signal_level?: number | null
          proactive_hint?: string | null
          recommended_action?: string | null
          recording_id?: string | null
          resistance_level?: number | null
          screen_analyzed?: boolean
          screen_coaching_hint?: string | null
          screen_content_summary?: string | null
          screen_content_type?: string | null
          seller_dominance?: number | null
          session_key?: string
          stall_duration_sec?: number | null
          stress_indicator_level?: number | null
          suggested_phrase?: string | null
          transcript_delta?: string | null
          ts_seconds?: number
          uncertainty_confidence?: number | null
          uncertainty_detected?: boolean
          uncertainty_phrase?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_call_intelligence_snapshots_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "call_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_attribution: {
        Row: {
          ad_id: string | null
          adset_id: string | null
          campaign_id: string | null
          case_id: string | null
          contact_id: string | null
          created_at: string
          fbclid: string | null
          gclid: string | null
          id: string
          landing_page: string | null
          msclkid: string | null
          organization_id: string
          raw_payload: Json | null
          referrer: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        Insert: {
          ad_id?: string | null
          adset_id?: string | null
          campaign_id?: string | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          fbclid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          msclkid?: string | null
          organization_id: string
          raw_payload?: Json | null
          referrer?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          ad_id?: string | null
          adset_id?: string | null
          campaign_id?: string | null
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          fbclid?: string | null
          gclid?: string | null
          id?: string
          landing_page?: string | null
          msclkid?: string | null
          organization_id?: string
          raw_payload?: Json | null
          referrer?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_attribution_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_attribution_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_attribution_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mfa_policy_probe: {
        Row: {
          created_at: string
          id: string
          note: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      module_status: {
        Row: {
          channel: string | null
          config: Json | null
          created_at: string
          enabled: boolean
          id: string
          installed_at: string | null
          installed_by: string | null
          last_error_at: string | null
          last_error_message: string | null
          last_event_at: string | null
          lock_reason: string | null
          lock_until: string | null
          locked: boolean | null
          module_key: string
          module_name: string
          organization_id: string
          status: Database["public"]["Enums"]["module_health"]
          updated_at: string
          version: string | null
        }
        Insert: {
          channel?: string | null
          config?: Json | null
          created_at?: string
          enabled?: boolean
          id?: string
          installed_at?: string | null
          installed_by?: string | null
          last_error_at?: string | null
          last_error_message?: string | null
          last_event_at?: string | null
          lock_reason?: string | null
          lock_until?: string | null
          locked?: boolean | null
          module_key: string
          module_name: string
          organization_id: string
          status?: Database["public"]["Enums"]["module_health"]
          updated_at?: string
          version?: string | null
        }
        Update: {
          channel?: string | null
          config?: Json | null
          created_at?: string
          enabled?: boolean
          id?: string
          installed_at?: string | null
          installed_by?: string | null
          last_error_at?: string | null
          last_error_message?: string | null
          last_event_at?: string | null
          lock_reason?: string | null
          lock_until?: string | null
          locked?: boolean | null
          module_key?: string
          module_name?: string
          organization_id?: string
          status?: Database["public"]["Enums"]["module_health"]
          updated_at?: string
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "module_status_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      module_version_history: {
        Row: {
          applied_at: string | null
          applied_by: string | null
          direction: string
          from_version: string | null
          id: string
          module_key: string
          notes: string | null
          organization_id: string
          to_version: string
        }
        Insert: {
          applied_at?: string | null
          applied_by?: string | null
          direction: string
          from_version?: string | null
          id?: string
          module_key: string
          notes?: string | null
          organization_id: string
          to_version: string
        }
        Update: {
          applied_at?: string | null
          applied_by?: string | null
          direction?: string
          from_version?: string | null
          id?: string
          module_key?: string
          notes?: string | null
          organization_id?: string
          to_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "module_version_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          case_id: string | null
          contact_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          is_demo: boolean
          metadata: Json
          note_text: string
          organization_id: string
          updated_at: string
          user_id: string | null
          visibility: Database["public"]["Enums"]["note_visibility"]
        }
        Insert: {
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_demo?: boolean
          metadata?: Json
          note_text: string
          organization_id: string
          updated_at?: string
          user_id?: string | null
          visibility?: Database["public"]["Enums"]["note_visibility"]
        }
        Update: {
          case_id?: string | null
          contact_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_demo?: boolean
          metadata?: Json
          note_text?: string
          organization_id?: string
          updated_at?: string
          user_id?: string | null
          visibility?: Database["public"]["Enums"]["note_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "notes_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          email_dispatched_at: string | null
          email_skip: boolean
          entity_id: string | null
          entity_type: string | null
          id: string
          link: string | null
          organization_id: string
          read_at: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          email_dispatched_at?: string | null
          email_skip?: boolean
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link?: string | null
          organization_id: string
          read_at?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          email_dispatched_at?: string | null
          email_skip?: boolean
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link?: string | null
          organization_id?: string
          read_at?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: []
      }
      oauth_states: {
        Row: {
          created_at: string
          expires_at: string
          organization_id: string
          provider: string
          state: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string
          organization_id: string
          provider: string
          state: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          organization_id?: string
          provider?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      objection_library: {
        Row: {
          category: string
          created_at: string
          difficulty: number
          example_response: string | null
          id: string
          ideal_response_structure: string
          is_active: boolean
          organization_id: string | null
          text: string
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          difficulty?: number
          example_response?: string | null
          id?: string
          ideal_response_structure: string
          is_active?: boolean
          organization_id?: string | null
          text: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          difficulty?: number
          example_response?: string | null
          id?: string
          ideal_response_structure?: string
          is_active?: boolean
          organization_id?: string | null
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "objection_library_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_api_keys: {
        Row: {
          id: string
          is_valid: boolean | null
          key_enc: string
          key_masked: string
          last_checked: string | null
          last_used_at: string | null
          organization_id: string
          provider: string
          set_at: string
          set_by: string | null
        }
        Insert: {
          id?: string
          is_valid?: boolean | null
          key_enc: string
          key_masked: string
          last_checked?: string | null
          last_used_at?: string | null
          organization_id: string
          provider: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          id?: string
          is_valid?: boolean | null
          key_enc?: string
          key_masked?: string
          last_checked?: string | null
          last_used_at?: string | null
          organization_id?: string
          provider?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_addons: {
        Row: {
          activated_at: string | null
          addon_key: Database["public"]["Enums"]["addon_key"]
          cancelled_at: string | null
          created_at: string
          flat_price_eur: number
          id: string
          included_seats: number
          monthly_surcharge_pct: number
          note: string | null
          organization_id: string
          per_user_overage_eur: number
          requested_at: string
          requested_by: string | null
          retention_days: number
          source_limit: number
          status: Database["public"]["Enums"]["addon_status"]
          tier: Database["public"]["Enums"]["addon_tier"]
          updated_at: string
        }
        Insert: {
          activated_at?: string | null
          addon_key: Database["public"]["Enums"]["addon_key"]
          cancelled_at?: string | null
          created_at?: string
          flat_price_eur?: number
          id?: string
          included_seats?: number
          monthly_surcharge_pct?: number
          note?: string | null
          organization_id: string
          per_user_overage_eur?: number
          requested_at?: string
          requested_by?: string | null
          retention_days: number
          source_limit: number
          status?: Database["public"]["Enums"]["addon_status"]
          tier: Database["public"]["Enums"]["addon_tier"]
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          addon_key?: Database["public"]["Enums"]["addon_key"]
          cancelled_at?: string | null
          created_at?: string
          flat_price_eur?: number
          id?: string
          included_seats?: number
          monthly_surcharge_pct?: number
          note?: string | null
          organization_id?: string
          per_user_overage_eur?: number
          requested_at?: string
          requested_by?: string | null
          retention_days?: number
          source_limit?: number
          status?: Database["public"]["Enums"]["addon_status"]
          tier?: Database["public"]["Enums"]["addon_tier"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_addons_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          email: string
          id: string
          invited_by: string | null
          joined_at: string | null
          organization_id: string
          role_id: string | null
          status: Database["public"]["Enums"]["member_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          organization_id: string
          role_id?: string | null
          status?: Database["public"]["Enums"]["member_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          organization_id?: string
          role_id?: string | null
          status?: Database["public"]["Enums"]["member_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          ai_feature_flags: Json
          billing_cycle: Database["public"]["Enums"]["billing_cycle"] | null
          created_at: string
          current_plan: Database["public"]["Enums"]["plan_tier"] | null
          domain: string | null
          id: string
          industry: string | null
          is_internal_eskalator: boolean
          logo_url: string | null
          main_topic: string | null
          name: string
          onboarding_completed_at: string | null
          plan_started_at: string | null
          pre_trial_plan: Database["public"]["Enums"]["plan_tier"] | null
          pre_trial_seat_limit_override: number | null
          primary_color: string | null
          products: Json
          seat_limit_override: number | null
          secondary_color: string | null
          sender_email: string | null
          slug: string
          smtp_from_email: string | null
          smtp_host: string | null
          smtp_password_encrypted: string | null
          smtp_port: number | null
          smtp_use_tls: boolean
          smtp_username: string | null
          target_audience: string | null
          tone_profile: Json
          trial_card_brand: string | null
          trial_card_exp: string | null
          trial_card_holder: string | null
          trial_card_last4: string | null
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
        }
        Insert: {
          ai_feature_flags?: Json
          billing_cycle?: Database["public"]["Enums"]["billing_cycle"] | null
          created_at?: string
          current_plan?: Database["public"]["Enums"]["plan_tier"] | null
          domain?: string | null
          id?: string
          industry?: string | null
          is_internal_eskalator?: boolean
          logo_url?: string | null
          main_topic?: string | null
          name: string
          onboarding_completed_at?: string | null
          plan_started_at?: string | null
          pre_trial_plan?: Database["public"]["Enums"]["plan_tier"] | null
          pre_trial_seat_limit_override?: number | null
          primary_color?: string | null
          products?: Json
          seat_limit_override?: number | null
          secondary_color?: string | null
          sender_email?: string | null
          slug: string
          smtp_from_email?: string | null
          smtp_host?: string | null
          smtp_password_encrypted?: string | null
          smtp_port?: number | null
          smtp_use_tls?: boolean
          smtp_username?: string | null
          target_audience?: string | null
          tone_profile?: Json
          trial_card_brand?: string | null
          trial_card_exp?: string | null
          trial_card_holder?: string | null
          trial_card_last4?: string | null
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
        }
        Update: {
          ai_feature_flags?: Json
          billing_cycle?: Database["public"]["Enums"]["billing_cycle"] | null
          created_at?: string
          current_plan?: Database["public"]["Enums"]["plan_tier"] | null
          domain?: string | null
          id?: string
          industry?: string | null
          is_internal_eskalator?: boolean
          logo_url?: string | null
          main_topic?: string | null
          name?: string
          onboarding_completed_at?: string | null
          plan_started_at?: string | null
          pre_trial_plan?: Database["public"]["Enums"]["plan_tier"] | null
          pre_trial_seat_limit_override?: number | null
          primary_color?: string | null
          products?: Json
          seat_limit_override?: number | null
          secondary_color?: string | null
          sender_email?: string | null
          slug?: string
          smtp_from_email?: string | null
          smtp_host?: string | null
          smtp_password_encrypted?: string | null
          smtp_port?: number | null
          smtp_use_tls?: boolean
          smtp_username?: string | null
          target_audience?: string | null
          tone_profile?: Json
          trial_card_brand?: string | null
          trial_card_exp?: string | null
          trial_card_holder?: string | null
          trial_card_last4?: string | null
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      outreach_campaign_contacts: {
        Row: {
          added_at: string
          assigned_to: string | null
          attempts: number
          campaign_id: string
          deal_id: string
          fonio_call_log_id: string | null
          id: string
          last_attempt_at: string | null
          next_attempt_at: string | null
          outcome: string | null
          outcome_notes: string | null
          status: string
        }
        Insert: {
          added_at?: string
          assigned_to?: string | null
          attempts?: number
          campaign_id: string
          deal_id: string
          fonio_call_log_id?: string | null
          id?: string
          last_attempt_at?: string | null
          next_attempt_at?: string | null
          outcome?: string | null
          outcome_notes?: string | null
          status?: string
        }
        Update: {
          added_at?: string
          assigned_to?: string | null
          attempts?: number
          campaign_id?: string
          deal_id?: string
          fonio_call_log_id?: string | null
          id?: string
          last_attempt_at?: string | null
          next_attempt_at?: string | null
          outcome?: string | null
          outcome_notes?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_campaign_contacts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_campaign_contacts_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_campaign_contacts_fonio_call_log_id_fkey"
            columns: ["fonio_call_log_id"]
            isOneToOne: false
            referencedRelation: "fonio_call_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_campaigns: {
        Row: {
          best_time_end: string
          best_time_start: string
          call_mode: string
          call_script_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          fonio_agent_id: string | null
          id: string
          name: string
          organization_id: string
          retry_delay_hours: number
          retry_max: number
          skip_weekends: boolean
          started_at: string | null
          status: string
          target_filter: Json
          target_stage: string | null
          updated_at: string
        }
        Insert: {
          best_time_end?: string
          best_time_start?: string
          call_mode?: string
          call_script_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          fonio_agent_id?: string | null
          id?: string
          name: string
          organization_id: string
          retry_delay_hours?: number
          retry_max?: number
          skip_weekends?: boolean
          started_at?: string | null
          status?: string
          target_filter?: Json
          target_stage?: string | null
          updated_at?: string
        }
        Update: {
          best_time_end?: string
          best_time_start?: string
          call_mode?: string
          call_script_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          fonio_agent_id?: string | null
          id?: string
          name?: string
          organization_id?: string
          retry_delay_hours?: number
          retry_max?: number
          skip_weekends?: boolean
          started_at?: string | null
          status?: string
          target_filter?: Json
          target_stage?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_campaigns_call_script_id_fkey"
            columns: ["call_script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_campaigns_fonio_agent_id_fkey"
            columns: ["fonio_agent_id"]
            isOneToOne: false
            referencedRelation: "fonio_agent_configs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_campaigns_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_lead_call_times: {
        Row: {
          created_at: string
          deal_id: string
          hour: number
          id: string
          organization_id: string
          reached_at: string
          via_fonio: boolean
          weekday: number
        }
        Insert: {
          created_at?: string
          deal_id: string
          hour: number
          id?: string
          organization_id: string
          reached_at: string
          via_fonio?: boolean
          weekday: number
        }
        Update: {
          created_at?: string
          deal_id?: string
          hour?: number
          id?: string
          organization_id?: string
          reached_at?: string
          via_fonio?: boolean
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "outreach_lead_call_times_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_lead_call_times_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      paired_devices: {
        Row: {
          created_at: string
          device_identifier: string | null
          device_label: string | null
          device_name: string | null
          id: string
          last_seen_at: string | null
          notification_permission_status: string | null
          organization_id: string
          paired_at: string
          platform: string | null
          push_token: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_identifier?: string | null
          device_label?: string | null
          device_name?: string | null
          id?: string
          last_seen_at?: string | null
          notification_permission_status?: string | null
          organization_id: string
          paired_at?: string
          platform?: string | null
          push_token?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_identifier?: string | null
          device_label?: string | null
          device_name?: string | null
          id?: string
          last_seen_at?: string | null
          notification_permission_status?: string | null
          organization_id?: string
          paired_at?: string
          platform?: string | null
          push_token?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pipeline_phase_automations: {
        Row: {
          allow_repeat: boolean
          calendar_event_duration_minutes: number | null
          calendar_event_title_template: string | null
          create_calendar_event: boolean
          create_task: boolean
          created_at: string
          created_by: string | null
          delay_days: number | null
          email_action: string
          email_template_id: string | null
          escalation_target_role: string | null
          execution_time: string | null
          id: string
          is_active: boolean
          max_repeats: number | null
          name: string | null
          notify_owner: boolean
          only_business_days: boolean
          organization_id: string
          repeat_enabled: boolean
          repeat_every_days: number | null
          skip_if_do_not_contact: boolean
          skip_if_open_task_exists: boolean
          skip_if_recent_contact_days: number | null
          stage_id: string
          task_due_in_days: number | null
          task_title_template: string | null
          trigger_type: string
          updated_at: string
          video_action: string
          video_provider_preference: string
          webhook_event: string | null
          whatsapp_action: string
          whatsapp_template_id: string | null
          write_timeline_entry: boolean
        }
        Insert: {
          allow_repeat?: boolean
          calendar_event_duration_minutes?: number | null
          calendar_event_title_template?: string | null
          create_calendar_event?: boolean
          create_task?: boolean
          created_at?: string
          created_by?: string | null
          delay_days?: number | null
          email_action?: string
          email_template_id?: string | null
          escalation_target_role?: string | null
          execution_time?: string | null
          id?: string
          is_active?: boolean
          max_repeats?: number | null
          name?: string | null
          notify_owner?: boolean
          only_business_days?: boolean
          organization_id: string
          repeat_enabled?: boolean
          repeat_every_days?: number | null
          skip_if_do_not_contact?: boolean
          skip_if_open_task_exists?: boolean
          skip_if_recent_contact_days?: number | null
          stage_id: string
          task_due_in_days?: number | null
          task_title_template?: string | null
          trigger_type?: string
          updated_at?: string
          video_action?: string
          video_provider_preference?: string
          webhook_event?: string | null
          whatsapp_action?: string
          whatsapp_template_id?: string | null
          write_timeline_entry?: boolean
        }
        Update: {
          allow_repeat?: boolean
          calendar_event_duration_minutes?: number | null
          calendar_event_title_template?: string | null
          create_calendar_event?: boolean
          create_task?: boolean
          created_at?: string
          created_by?: string | null
          delay_days?: number | null
          email_action?: string
          email_template_id?: string | null
          escalation_target_role?: string | null
          execution_time?: string | null
          id?: string
          is_active?: boolean
          max_repeats?: number | null
          name?: string | null
          notify_owner?: boolean
          only_business_days?: boolean
          organization_id?: string
          repeat_enabled?: boolean
          repeat_every_days?: number | null
          skip_if_do_not_contact?: boolean
          skip_if_open_task_exists?: boolean
          skip_if_recent_contact_days?: number | null
          stage_id?: string
          task_due_in_days?: number | null
          task_title_template?: string | null
          trigger_type?: string
          updated_at?: string
          video_action?: string
          video_provider_preference?: string
          webhook_event?: string | null
          whatsapp_action?: string
          whatsapp_template_id?: string | null
          write_timeline_entry?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_phase_automations_email_template_id_fkey"
            columns: ["email_template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_phase_automations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_phase_automations_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          auto_task_rules: Json
          color: string | null
          created_at: string
          default_call_type: string | null
          default_script_id: string | null
          id: string
          is_default_stage: boolean
          is_lost_stage: boolean
          is_won_stage: boolean
          name: string
          organization_id: string
          pipeline_id: string
          position: number
          required_fields: Json
          updated_at: string
          win_probability: number
        }
        Insert: {
          auto_task_rules?: Json
          color?: string | null
          created_at?: string
          default_call_type?: string | null
          default_script_id?: string | null
          id?: string
          is_default_stage?: boolean
          is_lost_stage?: boolean
          is_won_stage?: boolean
          name: string
          organization_id: string
          pipeline_id: string
          position: number
          required_fields?: Json
          updated_at?: string
          win_probability?: number
        }
        Update: {
          auto_task_rules?: Json
          color?: string | null
          created_at?: string
          default_call_type?: string | null
          default_script_id?: string | null
          id?: string
          is_default_stage?: boolean
          is_lost_stage?: boolean
          is_won_stage?: boolean
          name?: string
          organization_id?: string
          pipeline_id?: string
          position?: number
          required_fields?: Json
          updated_at?: string
          win_probability?: number
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_default_script_fk"
            columns: ["default_script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_stages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      pipelines: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipelines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_change_requests: {
        Row: {
          admin_response: string | null
          change_kind: string
          created_at: string
          current_billing_cycle:
            | Database["public"]["Enums"]["billing_cycle"]
            | null
          current_plan: Database["public"]["Enums"]["plan_tier"] | null
          id: string
          note: string | null
          organization_id: string
          processed_at: string | null
          processed_by: string | null
          requested_billing_cycle: Database["public"]["Enums"]["billing_cycle"]
          requested_by: string
          requested_plan: Database["public"]["Enums"]["plan_tier"]
          status: Database["public"]["Enums"]["plan_change_status"]
          updated_at: string
        }
        Insert: {
          admin_response?: string | null
          change_kind: string
          created_at?: string
          current_billing_cycle?:
            | Database["public"]["Enums"]["billing_cycle"]
            | null
          current_plan?: Database["public"]["Enums"]["plan_tier"] | null
          id?: string
          note?: string | null
          organization_id: string
          processed_at?: string | null
          processed_by?: string | null
          requested_billing_cycle: Database["public"]["Enums"]["billing_cycle"]
          requested_by: string
          requested_plan: Database["public"]["Enums"]["plan_tier"]
          status?: Database["public"]["Enums"]["plan_change_status"]
          updated_at?: string
        }
        Update: {
          admin_response?: string | null
          change_kind?: string
          created_at?: string
          current_billing_cycle?:
            | Database["public"]["Enums"]["billing_cycle"]
            | null
          current_plan?: Database["public"]["Enums"]["plan_tier"] | null
          id?: string
          note?: string | null
          organization_id?: string
          processed_at?: string | null
          processed_by?: string | null
          requested_billing_cycle?: Database["public"]["Enums"]["billing_cycle"]
          requested_by?: string
          requested_plan?: Database["public"]["Enums"]["plan_tier"]
          status?: Database["public"]["Enums"]["plan_change_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_change_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_entries: {
        Row: {
          created_at: string
          created_by: string | null
          helpful_count: number
          id: string
          objection_type: string
          organization_id: string
          playbook_id: string
          responses: Json
          status: string
          trigger_phrases: string[]
          unhelpful_count: number
          updated_at: string
          usage_count: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          helpful_count?: number
          id?: string
          objection_type: string
          organization_id: string
          playbook_id: string
          responses?: Json
          status?: string
          trigger_phrases?: string[]
          unhelpful_count?: number
          updated_at?: string
          usage_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          helpful_count?: number
          id?: string
          objection_type?: string
          organization_id?: string
          playbook_id?: string
          responses?: Json
          status?: string
          trigger_phrases?: string[]
          unhelpful_count?: number
          updated_at?: string
          usage_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "playbook_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_entries_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      playbooks: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_default: boolean
          name: string
          organization_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbooks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          department: string | null
          email: string
          full_name: string | null
          id: string
          is_active: boolean
          job_title: string | null
          last_login_at: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          email: string
          full_name?: string | null
          id: string
          is_active?: boolean
          job_title?: string | null
          last_login_at?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          email?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          job_title?: string | null
          last_login_at?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          organization_id: string | null
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          organization_id?: string | null
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          organization_id?: string | null
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      recording_policies: {
        Row: {
          consent_required_for_analysis: boolean
          created_at: string
          id: string
          lead_source_id: string | null
          mode: Database["public"]["Enums"]["recording_mode"]
          organization_id: string
          pipeline_id: string | null
          updated_at: string
        }
        Insert: {
          consent_required_for_analysis?: boolean
          created_at?: string
          id?: string
          lead_source_id?: string | null
          mode?: Database["public"]["Enums"]["recording_mode"]
          organization_id: string
          pipeline_id?: string | null
          updated_at?: string
        }
        Update: {
          consent_required_for_analysis?: boolean
          created_at?: string
          id?: string
          lead_source_id?: string | null
          mode?: Database["public"]["Enums"]["recording_mode"]
          organization_id?: string
          pipeline_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system_role: boolean
          name: string
          organization_id: string | null
          permissions: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system_role?: boolean
          name: string
          organization_id?: string | null
          permissions?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system_role?: boolean
          name?: string
          organization_id?: string | null
          permissions?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          created_at: string
          filters: Json
          id: string
          name: string
          organization_id: string
          scope: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          filters?: Json
          id?: string
          name: string
          organization_id: string
          scope: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          filters?: Json
          id?: string
          name?: string
          organization_id?: string
          scope?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      scheduled_automation_jobs: {
        Row: {
          automation_id: string
          created_at: string
          deal_id: string
          due_at: string
          error_message: string | null
          executed_at: string | null
          id: string
          last_checked_at: string | null
          organization_id: string
          repeat_number: number
          skipped_reason: string | null
          stage_id: string
          status: string
          updated_at: string
        }
        Insert: {
          automation_id: string
          created_at?: string
          deal_id: string
          due_at: string
          error_message?: string | null
          executed_at?: string | null
          id?: string
          last_checked_at?: string | null
          organization_id: string
          repeat_number?: number
          skipped_reason?: string | null
          stage_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          automation_id?: string
          created_at?: string
          deal_id?: string
          due_at?: string
          error_message?: string | null
          executed_at?: string | null
          id?: string
          last_checked_at?: string | null
          organization_id?: string
          repeat_number?: number
          skipped_reason?: string | null
          stage_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_automation_jobs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "pipeline_phase_automations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_automation_jobs_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_automation_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_automation_jobs_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      score_events: {
        Row: {
          case_id: string | null
          created_at: string
          id: string
          metadata: Json | null
          organization_id: string
          points_delta: number
          reason: string | null
          scoring_rule_id: string | null
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          organization_id: string
          points_delta: number
          reason?: string | null
          scoring_rule_id?: string | null
        }
        Update: {
          case_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          organization_id?: string
          points_delta?: number
          reason?: string | null
          scoring_rule_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "score_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_scoring_rule_id_fkey"
            columns: ["scoring_rule_id"]
            isOneToOne: false
            referencedRelation: "scoring_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      score_scales: {
        Row: {
          bands: Json
          created_at: string
          description: string | null
          direction: string
          id: string
          is_system: boolean
          label: string
          max_value: number
          min_value: number
          organization_id: string
          scale_key: string
          unit: string
          updated_at: string
        }
        Insert: {
          bands?: Json
          created_at?: string
          description?: string | null
          direction?: string
          id?: string
          is_system?: boolean
          label: string
          max_value?: number
          min_value?: number
          organization_id: string
          scale_key: string
          unit?: string
          updated_at?: string
        }
        Update: {
          bands?: Json
          created_at?: string
          description?: string | null
          direction?: string
          id?: string
          is_system?: boolean
          label?: string
          max_value?: number
          min_value?: number
          organization_id?: string
          scale_key?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "score_scales_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_profiles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scoring_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_rules: {
        Row: {
          created_at: string
          description: string | null
          field_name: string | null
          id: string
          is_active: boolean
          name: string
          operator: string | null
          organization_id: string
          points: number
          priority: number
          scoring_profile_id: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          field_name?: string | null
          id?: string
          is_active?: boolean
          name: string
          operator?: string | null
          organization_id: string
          points?: number
          priority?: number
          scoring_profile_id: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          created_at?: string
          description?: string | null
          field_name?: string | null
          id?: string
          is_active?: boolean
          name?: string
          operator?: string | null
          organization_id?: string
          points?: number
          priority?: number
          scoring_profile_id?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "scoring_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scoring_rules_scoring_profile_id_fkey"
            columns: ["scoring_profile_id"]
            isOneToOne: false
            referencedRelation: "scoring_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          id: string
          key: string
          organization_id: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          id?: string
          key: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          id?: string
          key?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sparring_sessions: {
        Row: {
          company_context: string | null
          company_context_fetched_at: string | null
          company_context_url: string | null
          created_at: string
          difficulty: number
          duration_sec: number
          ended_at: string | null
          evaluation: Json | null
          framework: string
          id: string
          mode: string
          organization_id: string
          overall_score: number | null
          role: string
          scenario: string | null
          started_at: string
          status: string
          transcript: Json
          updated_at: string
          user_id: string
          voice_metrics: Json | null
        }
        Insert: {
          company_context?: string | null
          company_context_fetched_at?: string | null
          company_context_url?: string | null
          created_at?: string
          difficulty?: number
          duration_sec?: number
          ended_at?: string | null
          evaluation?: Json | null
          framework: string
          id?: string
          mode?: string
          organization_id: string
          overall_score?: number | null
          role: string
          scenario?: string | null
          started_at?: string
          status?: string
          transcript?: Json
          updated_at?: string
          user_id: string
          voice_metrics?: Json | null
        }
        Update: {
          company_context?: string | null
          company_context_fetched_at?: string | null
          company_context_url?: string | null
          created_at?: string
          difficulty?: number
          duration_sec?: number
          ended_at?: string | null
          evaluation?: Json | null
          framework?: string
          id?: string
          mode?: string
          organization_id?: string
          overall_score?: number | null
          role?: string
          scenario?: string | null
          started_at?: string
          status?: string
          transcript?: Json
          updated_at?: string
          user_id?: string
          voice_metrics?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "sparring_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          organization_id: string | null
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          organization_id?: string | null
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          organization_id?: string | null
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      system_health_checks: {
        Row: {
          created_at: string
          details: Json | null
          error_message: string | null
          id: string
          last_checked_at: string
          module_name: string
          organization_id: string | null
          status: Database["public"]["Enums"]["module_health"]
        }
        Insert: {
          created_at?: string
          details?: Json | null
          error_message?: string | null
          id?: string
          last_checked_at?: string
          module_name: string
          organization_id?: string | null
          status: Database["public"]["Enums"]["module_health"]
        }
        Update: {
          created_at?: string
          details?: Json | null
          error_message?: string | null
          id?: string
          last_checked_at?: string
          module_name?: string
          organization_id?: string | null
          status?: Database["public"]["Enums"]["module_health"]
        }
        Relationships: [
          {
            foreignKeyName: "system_health_checks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          ai_reason: string | null
          assigned_to: string | null
          auto_generated: boolean
          call_session_id: string | null
          case_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_at: string | null
          id: string
          is_demo: boolean
          organization_id: string
          priority: Database["public"]["Enums"]["task_priority"]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          type: Database["public"]["Enums"]["task_type"]
          updated_at: string
        }
        Insert: {
          ai_reason?: string | null
          assigned_to?: string | null
          auto_generated?: boolean
          call_session_id?: string | null
          case_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          is_demo?: boolean
          organization_id: string
          priority?: Database["public"]["Enums"]["task_priority"]
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Update: {
          ai_reason?: string | null
          assigned_to?: string | null
          auto_generated?: boolean
          call_session_id?: string | null
          case_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          is_demo?: boolean
          organization_id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          type?: Database["public"]["Enums"]["task_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_call_session_id_fkey"
            columns: ["call_session_id"]
            isOneToOne: false
            referencedRelation: "call_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          lead_user_id: string | null
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_user_id?: string | null
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_user_id?: string | null
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      telephony_call_events: {
        Row: {
          created_at: string
          direction: string | null
          endpoint: string | null
          event_type: string
          id: string
          message: string | null
          occurred_at: string
          organization_id: string
          provider: string | null
          provider_call_id: string | null
          raw_payload: Json | null
          state: string | null
          state_reason: string | null
          status_code: number | null
          telephony_call_id: string | null
        }
        Insert: {
          created_at?: string
          direction?: string | null
          endpoint?: string | null
          event_type: string
          id?: string
          message?: string | null
          occurred_at?: string
          organization_id: string
          provider?: string | null
          provider_call_id?: string | null
          raw_payload?: Json | null
          state?: string | null
          state_reason?: string | null
          status_code?: number | null
          telephony_call_id?: string | null
        }
        Update: {
          created_at?: string
          direction?: string | null
          endpoint?: string | null
          event_type?: string
          id?: string
          message?: string | null
          occurred_at?: string
          organization_id?: string
          provider?: string | null
          provider_call_id?: string | null
          raw_payload?: Json | null
          state?: string | null
          state_reason?: string | null
          status_code?: number | null
          telephony_call_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telephony_call_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telephony_call_events_telephony_call_id_fkey"
            columns: ["telephony_call_id"]
            isOneToOne: false
            referencedRelation: "telephony_calls"
            referencedColumns: ["id"]
          },
        ]
      }
      telephony_calls: {
        Row: {
          answered_at: string | null
          call_activity_id: string | null
          call_outcome: string | null
          caller_extension: string | null
          campaign_id: string | null
          case_id: string | null
          connected_at: string | null
          contact_id: string | null
          contact_row_id: string | null
          created_at: string
          direction: string
          duration_seconds: number | null
          ended_at: string | null
          from_number: string | null
          hangup_by: string | null
          hangup_cause: string | null
          id: string
          initiated_at: string | null
          is_demo: boolean
          last_event_at: string | null
          organization_id: string
          outbound_started_at: string | null
          outcome_set_at: string | null
          provider: string
          provider_call_id: string | null
          raw_payload: Json | null
          recording_url: string | null
          ring_seconds: number | null
          ringing_at: string | null
          sip_accepted_at: string | null
          state: string
          state_reason: string | null
          status: string
          to_number: string | null
          to_number_normalized: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          answered_at?: string | null
          call_activity_id?: string | null
          call_outcome?: string | null
          caller_extension?: string | null
          campaign_id?: string | null
          case_id?: string | null
          connected_at?: string | null
          contact_id?: string | null
          contact_row_id?: string | null
          created_at?: string
          direction?: string
          duration_seconds?: number | null
          ended_at?: string | null
          from_number?: string | null
          hangup_by?: string | null
          hangup_cause?: string | null
          id?: string
          initiated_at?: string | null
          is_demo?: boolean
          last_event_at?: string | null
          organization_id: string
          outbound_started_at?: string | null
          outcome_set_at?: string | null
          provider: string
          provider_call_id?: string | null
          raw_payload?: Json | null
          recording_url?: string | null
          ring_seconds?: number | null
          ringing_at?: string | null
          sip_accepted_at?: string | null
          state?: string
          state_reason?: string | null
          status?: string
          to_number?: string | null
          to_number_normalized?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          answered_at?: string | null
          call_activity_id?: string | null
          call_outcome?: string | null
          caller_extension?: string | null
          campaign_id?: string | null
          case_id?: string | null
          connected_at?: string | null
          contact_id?: string | null
          contact_row_id?: string | null
          created_at?: string
          direction?: string
          duration_seconds?: number | null
          ended_at?: string | null
          from_number?: string | null
          hangup_by?: string | null
          hangup_cause?: string | null
          id?: string
          initiated_at?: string | null
          is_demo?: boolean
          last_event_at?: string | null
          organization_id?: string
          outbound_started_at?: string | null
          outcome_set_at?: string | null
          provider?: string
          provider_call_id?: string | null
          raw_payload?: Json | null
          recording_url?: string | null
          ring_seconds?: number | null
          ringing_at?: string | null
          sip_accepted_at?: string | null
          state?: string
          state_reason?: string | null
          status?: string
          to_number?: string | null
          to_number_normalized?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telephony_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telephony_calls_contact_row_id_fkey"
            columns: ["contact_row_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaign_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telephony_calls_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      telephony_integrations: {
        Row: {
          api_base_url: string | null
          api_password_encrypted: string | null
          api_token_encrypted: string | null
          api_username_encrypted: string | null
          capabilities: Json
          central_from_allow_user_override: boolean
          central_from_caller_id: string | null
          central_from_enabled: boolean
          central_from_label: string | null
          central_from_number: string | null
          clicktodial_url_template: string | null
          consent_announcement_enabled: boolean
          consent_announcement_lang: string
          consent_announcement_pause_sec: number
          consent_announcement_text: string | null
          consent_announcement_voice: string
          consent_skip_if_returning: boolean
          created_at: string
          created_by: string | null
          default_caller_id: string | null
          default_from_number: string | null
          display_name: string | null
          id: string
          is_active: boolean
          last_test_at: string | null
          last_test_message: string | null
          last_test_ok: boolean | null
          organization_id: string
          provider: string
          provider_mode: string
          updated_at: string
          updated_by: string | null
          webhook_last_error: string | null
          webhook_last_event_at: string | null
          webhook_secret_encrypted: string
        }
        Insert: {
          api_base_url?: string | null
          api_password_encrypted?: string | null
          api_token_encrypted?: string | null
          api_username_encrypted?: string | null
          capabilities?: Json
          central_from_allow_user_override?: boolean
          central_from_caller_id?: string | null
          central_from_enabled?: boolean
          central_from_label?: string | null
          central_from_number?: string | null
          clicktodial_url_template?: string | null
          consent_announcement_enabled?: boolean
          consent_announcement_lang?: string
          consent_announcement_pause_sec?: number
          consent_announcement_text?: string | null
          consent_announcement_voice?: string
          consent_skip_if_returning?: boolean
          created_at?: string
          created_by?: string | null
          default_caller_id?: string | null
          default_from_number?: string | null
          display_name?: string | null
          id?: string
          is_active?: boolean
          last_test_at?: string | null
          last_test_message?: string | null
          last_test_ok?: boolean | null
          organization_id: string
          provider?: string
          provider_mode?: string
          updated_at?: string
          updated_by?: string | null
          webhook_last_error?: string | null
          webhook_last_event_at?: string | null
          webhook_secret_encrypted?: string
        }
        Update: {
          api_base_url?: string | null
          api_password_encrypted?: string | null
          api_token_encrypted?: string | null
          api_username_encrypted?: string | null
          capabilities?: Json
          central_from_allow_user_override?: boolean
          central_from_caller_id?: string | null
          central_from_enabled?: boolean
          central_from_label?: string | null
          central_from_number?: string | null
          clicktodial_url_template?: string | null
          consent_announcement_enabled?: boolean
          consent_announcement_lang?: string
          consent_announcement_pause_sec?: number
          consent_announcement_text?: string | null
          consent_announcement_voice?: string
          consent_skip_if_returning?: boolean
          created_at?: string
          created_by?: string | null
          default_caller_id?: string | null
          default_from_number?: string | null
          display_name?: string | null
          id?: string
          is_active?: boolean
          last_test_at?: string | null
          last_test_message?: string | null
          last_test_ok?: boolean | null
          organization_id?: string
          provider?: string
          provider_mode?: string
          updated_at?: string
          updated_by?: string | null
          webhook_last_error?: string | null
          webhook_last_event_at?: string | null
          webhook_secret_encrypted?: string
        }
        Relationships: [
          {
            foreignKeyName: "telephony_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      telephony_provider_caps: {
        Row: {
          call_metadata: boolean
          call_recording: boolean
          created_at: string
          label: string
          live_audio: boolean
          provider: string
          setup_notes: string | null
          sms: boolean
        }
        Insert: {
          call_metadata?: boolean
          call_recording?: boolean
          created_at?: string
          label: string
          live_audio?: boolean
          provider: string
          setup_notes?: string | null
          sms?: boolean
        }
        Update: {
          call_metadata?: boolean
          call_recording?: boolean
          created_at?: string
          label?: string
          live_audio?: boolean
          provider?: string
          setup_notes?: string | null
          sms?: boolean
        }
        Relationships: []
      }
      telephony_webhook_events: {
        Row: {
          error_message: string | null
          event_id: string | null
          event_type: string | null
          http_status: number
          id: string
          organization_id: string
          payload: Json | null
          provider: string
          provider_call_id: string | null
          received_at: string
          request_headers: Json | null
          signature_method: string | null
          signature_valid: boolean
          source_ip: unknown
          user_agent: string | null
        }
        Insert: {
          error_message?: string | null
          event_id?: string | null
          event_type?: string | null
          http_status: number
          id?: string
          organization_id: string
          payload?: Json | null
          provider: string
          provider_call_id?: string | null
          received_at?: string
          request_headers?: Json | null
          signature_method?: string | null
          signature_valid: boolean
          source_ip?: unknown
          user_agent?: string | null
        }
        Update: {
          error_message?: string | null
          event_id?: string | null
          event_type?: string | null
          http_status?: number
          id?: string
          organization_id?: string
          payload?: Json | null
          provider?: string
          provider_call_id?: string | null
          received_at?: string
          request_headers?: Json | null
          signature_method?: string | null
          signature_valid?: boolean
          source_ip?: unknown
          user_agent?: string | null
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          id: string
          is_valid: boolean | null
          key_enc: string
          key_masked: string
          last_checked: string | null
          organization_id: string
          provider: string
          set_at: string
          user_id: string
        }
        Insert: {
          id?: string
          is_valid?: boolean | null
          key_enc: string
          key_masked: string
          last_checked?: string | null
          organization_id: string
          provider: string
          set_at?: string
          user_id: string
        }
        Update: {
          id?: string
          is_valid?: boolean | null
          key_enc?: string
          key_masked?: string
          last_checked?: string | null
          organization_id?: string
          provider?: string
          set_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_calendar_integrations: {
        Row: {
          access_token_encrypted: string | null
          account_email: string | null
          calendar_id: string | null
          created_at: string
          id: string
          is_connected: boolean
          last_error: string | null
          last_sync_at: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted: string | null
          sync_enabled: boolean
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token_encrypted?: string | null
          account_email?: string | null
          calendar_id?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          last_error?: string | null
          last_sync_at?: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted?: string | null
          sync_enabled?: boolean
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          account_email?: string | null
          calendar_id?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          last_error?: string | null
          last_sync_at?: string | null
          organization_id?: string
          provider?: string
          refresh_token_encrypted?: string | null
          sync_enabled?: boolean
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_calendar_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_calendly_integrations: {
        Row: {
          auth_method: string
          calendly_organization_uri: string | null
          calendly_scheduling_url: string | null
          calendly_user_email: string | null
          calendly_user_uri: string | null
          created_at: string
          id: string
          is_connected: boolean
          last_connected_at: string | null
          last_error: string | null
          oauth_access_token_encrypted: string | null
          oauth_client_id: string | null
          oauth_client_secret_encrypted: string | null
          oauth_refresh_token_encrypted: string | null
          oauth_token_expires_at: string | null
          organization_id: string
          personal_access_token_encrypted: string | null
          updated_at: string
          user_id: string
          webhook_events: Json | null
          webhook_scope: string | null
          webhook_signing_key_encrypted: string | null
          webhook_subscription_uri: string | null
        }
        Insert: {
          auth_method?: string
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          last_connected_at?: string | null
          last_error?: string | null
          oauth_access_token_encrypted?: string | null
          oauth_client_id?: string | null
          oauth_client_secret_encrypted?: string | null
          oauth_refresh_token_encrypted?: string | null
          oauth_token_expires_at?: string | null
          organization_id: string
          personal_access_token_encrypted?: string | null
          updated_at?: string
          user_id: string
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_signing_key_encrypted?: string | null
          webhook_subscription_uri?: string | null
        }
        Update: {
          auth_method?: string
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string
          id?: string
          is_connected?: boolean
          last_connected_at?: string | null
          last_error?: string | null
          oauth_access_token_encrypted?: string | null
          oauth_client_id?: string | null
          oauth_client_secret_encrypted?: string | null
          oauth_refresh_token_encrypted?: string | null
          oauth_token_expires_at?: string | null
          organization_id?: string
          personal_access_token_encrypted?: string | null
          updated_at?: string
          user_id?: string
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_signing_key_encrypted?: string | null
          webhook_subscription_uri?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_calendly_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_connections: {
        Row: {
          created_at: string
          email_address: string | null
          email_display_name: string | null
          email_imap_host: string | null
          email_imap_port: number | null
          email_last_error: string | null
          email_provider: string | null
          email_smtp_host: string | null
          email_smtp_port: number | null
          email_status: string
          google_oauth_access_token_encrypted: string | null
          google_oauth_email: string | null
          google_oauth_expires_at: string | null
          google_oauth_refresh_token_encrypted: string | null
          google_oauth_scope: string | null
          id: string
          imap_password_enc_version: number | null
          imap_password_encrypted: string | null
          last_sync_at: string | null
          last_sync_error: string | null
          last_sync_matched: number | null
          last_sync_processed: number | null
          last_sync_status: string | null
          last_test_at: string | null
          last_test_imap_message: string | null
          last_test_imap_ok: boolean | null
          last_test_smtp_message: string | null
          last_test_smtp_ok: boolean | null
          organization_id: string
          smtp_password_enc_version: number | null
          smtp_password_encrypted: string | null
          smtp_username: string | null
          telephony_caller_id: string | null
          telephony_extension: string | null
          telephony_status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email_address?: string | null
          email_display_name?: string | null
          email_imap_host?: string | null
          email_imap_port?: number | null
          email_last_error?: string | null
          email_provider?: string | null
          email_smtp_host?: string | null
          email_smtp_port?: number | null
          email_status?: string
          google_oauth_access_token_encrypted?: string | null
          google_oauth_email?: string | null
          google_oauth_expires_at?: string | null
          google_oauth_refresh_token_encrypted?: string | null
          google_oauth_scope?: string | null
          id?: string
          imap_password_enc_version?: number | null
          imap_password_encrypted?: string | null
          last_sync_at?: string | null
          last_sync_error?: string | null
          last_sync_matched?: number | null
          last_sync_processed?: number | null
          last_sync_status?: string | null
          last_test_at?: string | null
          last_test_imap_message?: string | null
          last_test_imap_ok?: boolean | null
          last_test_smtp_message?: string | null
          last_test_smtp_ok?: boolean | null
          organization_id: string
          smtp_password_enc_version?: number | null
          smtp_password_encrypted?: string | null
          smtp_username?: string | null
          telephony_caller_id?: string | null
          telephony_extension?: string | null
          telephony_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_address?: string | null
          email_display_name?: string | null
          email_imap_host?: string | null
          email_imap_port?: number | null
          email_last_error?: string | null
          email_provider?: string | null
          email_smtp_host?: string | null
          email_smtp_port?: number | null
          email_status?: string
          google_oauth_access_token_encrypted?: string | null
          google_oauth_email?: string | null
          google_oauth_expires_at?: string | null
          google_oauth_refresh_token_encrypted?: string | null
          google_oauth_scope?: string | null
          id?: string
          imap_password_enc_version?: number | null
          imap_password_encrypted?: string | null
          last_sync_at?: string | null
          last_sync_error?: string | null
          last_sync_matched?: number | null
          last_sync_processed?: number | null
          last_sync_status?: string | null
          last_test_at?: string | null
          last_test_imap_message?: string | null
          last_test_imap_ok?: boolean | null
          last_test_smtp_message?: string | null
          last_test_smtp_ok?: boolean | null
          organization_id?: string
          smtp_password_enc_version?: number | null
          smtp_password_encrypted?: string | null
          smtp_username?: string | null
          telephony_caller_id?: string | null
          telephony_extension?: string | null
          telephony_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_devices: {
        Row: {
          created_at: string
          device_name: string
          id: string
          is_active: boolean
          last_seen_at: string | null
          organization_id: string
          paired_at: string
          phone_number: string | null
          platform: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          device_name: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          organization_id: string
          paired_at?: string
          phone_number?: string | null
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          organization_id?: string
          paired_at?: string
          phone_number?: string | null
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_email_integrations: {
        Row: {
          access_token_encrypted: string | null
          created_at: string
          display_name: string | null
          from_address: string | null
          id: string
          is_connected: boolean
          last_error: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted: string | null
          smtp_host: string | null
          smtp_port: number | null
          smtp_secure: boolean | null
          smtp_username: string | null
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token_encrypted?: string | null
          created_at?: string
          display_name?: string | null
          from_address?: string | null
          id?: string
          is_connected?: boolean
          last_error?: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted?: string | null
          smtp_host?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean | null
          smtp_username?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          created_at?: string
          display_name?: string | null
          from_address?: string | null
          id?: string
          is_connected?: boolean
          last_error?: string | null
          organization_id?: string
          provider?: string
          refresh_token_encrypted?: string | null
          smtp_host?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean | null
          smtp_username?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_email_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_feature_tours: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          started_at: string | null
          status: string
          step_index: number
          tour_key: string
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          started_at?: string | null
          status?: string
          step_index?: number
          tour_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          started_at?: string | null
          status?: string
          step_index?: number
          tour_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_notification_prefs: {
        Row: {
          auto_open_inbound: boolean
          created_at: string
          id: string
          organization_id: string | null
          push_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_open_inbound?: boolean
          created_at?: string
          id?: string
          organization_id?: string | null
          push_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_open_inbound?: boolean
          created_at?: string
          id?: string
          organization_id?: string | null
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_passkeys: {
        Row: {
          aaguid: string | null
          backup_eligible: boolean
          backup_state: boolean
          counter: number
          created_at: string
          credential_id: string
          device_name: string
          id: string
          last_used_at: string | null
          public_key: string
          transports: string[]
          user_id: string
        }
        Insert: {
          aaguid?: string | null
          backup_eligible?: boolean
          backup_state?: boolean
          counter?: number
          created_at?: string
          credential_id: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          public_key: string
          transports?: string[]
          user_id: string
        }
        Update: {
          aaguid?: string | null
          backup_eligible?: boolean
          backup_state?: boolean
          counter?: number
          created_at?: string
          credential_id?: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          public_key?: string
          transports?: string[]
          user_id?: string
        }
        Relationships: []
      }
      user_video_integrations: {
        Row: {
          access_token_encrypted: string | null
          account_email: string | null
          created_at: string
          id: string
          is_default: boolean
          last_checked_at: string | null
          last_error: string | null
          last_notified_expiry_at: string | null
          manual_meeting_url: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted: string | null
          scopes: string[] | null
          status: string
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token_encrypted?: string | null
          account_email?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_notified_expiry_at?: string | null
          manual_meeting_url?: string | null
          organization_id: string
          provider: string
          refresh_token_encrypted?: string | null
          scopes?: string[] | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_encrypted?: string | null
          account_email?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_notified_expiry_at?: string | null
          manual_meeting_url?: string | null
          organization_id?: string
          provider?: string
          refresh_token_encrypted?: string | null
          scopes?: string[] | null
          status?: string
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_video_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      video_meetings: {
        Row: {
          created_at: string
          created_by: string | null
          deal_id: string | null
          end_time: string | null
          external_meeting_id: string | null
          id: string
          is_demo: boolean
          meeting_url: string
          organization_id: string
          provider: string
          start_time: string | null
          status: string
          topic: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          end_time?: string | null
          external_meeting_id?: string | null
          id?: string
          is_demo?: boolean
          meeting_url: string
          organization_id: string
          provider: string
          start_time?: string | null
          status?: string
          topic?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          end_time?: string | null
          external_meeting_id?: string | null
          id?: string
          is_demo?: boolean
          meeting_url?: string
          organization_id?: string
          provider?: string
          start_time?: string | null
          status?: string
          topic?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_meetings_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_meetings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      webauthn_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          type: string
          user_id: string | null
        }
        Insert: {
          challenge: string
          created_at?: string
          expires_at?: string
          id?: string
          type: string
          user_id?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      webhook_deliveries: {
        Row: {
          attempt_count: number
          created_at: string
          error_message: string | null
          event_type: string
          id: string
          last_attempt_at: string | null
          next_retry_at: string | null
          organization_id: string
          payload: Json | null
          response_body_sanitized: string | null
          response_status: number | null
          status: Database["public"]["Enums"]["webhook_status"]
          updated_at: string
          webhook_endpoint_id: string | null
        }
        Insert: {
          attempt_count?: number
          created_at?: string
          error_message?: string | null
          event_type: string
          id?: string
          last_attempt_at?: string | null
          next_retry_at?: string | null
          organization_id: string
          payload?: Json | null
          response_body_sanitized?: string | null
          response_status?: number | null
          status?: Database["public"]["Enums"]["webhook_status"]
          updated_at?: string
          webhook_endpoint_id?: string | null
        }
        Update: {
          attempt_count?: number
          created_at?: string
          error_message?: string | null
          event_type?: string
          id?: string
          last_attempt_at?: string | null
          next_retry_at?: string | null
          organization_id?: string
          payload?: Json | null
          response_body_sanitized?: string | null
          response_status?: number | null
          status?: Database["public"]["Enums"]["webhook_status"]
          updated_at?: string
          webhook_endpoint_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_deliveries_webhook_endpoint_id_fkey"
            columns: ["webhook_endpoint_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_endpoints: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          organization_id: string
          retry_policy: Json | null
          secret_hash: string | null
          subscribed_events: Json
          target_url: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          organization_id: string
          retry_policy?: Json | null
          secret_hash?: string | null
          subscribed_events?: Json
          target_url: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string
          retry_policy?: Json | null
          secret_hash?: string | null
          subscribed_events?: Json
          target_url?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      coaching_rep_objections: {
        Row: {
          fail_rate_pct: number | null
          lost_after: number | null
          objection_type: string | null
          occurrences: number | null
          organization_id: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      coaching_rep_stats: {
        Row: {
          avg_duration_sec: number | null
          avg_score_delta: number | null
          calls_30d: number | null
          calls_analyzed: number | null
          calls_total: number | null
          last_call_at: string | null
          negative_calls: number | null
          organization_id: string | null
          positive_calls: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_calendly_integrations_admin_overview: {
        Row: {
          auth_method: string | null
          calendly_organization_uri: string | null
          calendly_scheduling_url: string | null
          calendly_user_email: string | null
          calendly_user_uri: string | null
          created_at: string | null
          has_oauth_access_token: boolean | null
          has_oauth_client_secret: boolean | null
          has_oauth_refresh_token: boolean | null
          has_personal_access_token: boolean | null
          has_webhook_signing_key: boolean | null
          id: string | null
          is_connected: boolean | null
          last_connected_at: string | null
          last_error: string | null
          oauth_client_id: string | null
          oauth_token_expires_at: string | null
          organization_id: string | null
          updated_at: string | null
          user_id: string | null
          webhook_events: Json | null
          webhook_scope: string | null
          webhook_subscription_uri: string | null
        }
        Insert: {
          auth_method?: string | null
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string | null
          has_oauth_access_token?: never
          has_oauth_client_secret?: never
          has_oauth_refresh_token?: never
          has_personal_access_token?: never
          has_webhook_signing_key?: never
          id?: string | null
          is_connected?: boolean | null
          last_connected_at?: string | null
          last_error?: string | null
          oauth_client_id?: string | null
          oauth_token_expires_at?: string | null
          organization_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_subscription_uri?: string | null
        }
        Update: {
          auth_method?: string | null
          calendly_organization_uri?: string | null
          calendly_scheduling_url?: string | null
          calendly_user_email?: string | null
          calendly_user_uri?: string | null
          created_at?: string | null
          has_oauth_access_token?: never
          has_oauth_client_secret?: never
          has_oauth_refresh_token?: never
          has_personal_access_token?: never
          has_webhook_signing_key?: never
          id?: string | null
          is_connected?: boolean | null
          last_connected_at?: string | null
          last_error?: string | null
          oauth_client_id?: string | null
          oauth_token_expires_at?: string | null
          organization_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          webhook_events?: Json | null
          webhook_scope?: string | null
          webhook_subscription_uri?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_calendly_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_video_integrations_admin: {
        Row: {
          account_email: string | null
          created_at: string | null
          has_access_token: boolean | null
          has_manual_url: boolean | null
          id: string | null
          is_default: boolean | null
          last_checked_at: string | null
          last_error: string | null
          organization_id: string | null
          provider: string | null
          scopes: string[] | null
          status: string | null
          token_expires_at: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          account_email?: string | null
          created_at?: string | null
          has_access_token?: never
          has_manual_url?: never
          id?: string | null
          is_default?: boolean | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id?: string | null
          provider?: string | null
          scopes?: string[] | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          account_email?: string | null
          created_at?: string | null
          has_access_token?: never
          has_manual_url?: never
          id?: string | null
          is_default?: boolean | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id?: string | null
          provider?: string | null
          scopes?: string[] | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_video_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      v_script_analytics_summary: {
        Row: {
          auto_jumps: number | null
          avg_confidence: number | null
          avg_section_duration_sec: number | null
          distinct_deals: number | null
          lost_events: number | null
          organization_id: string | null
          run_count: number | null
          script_id: string | null
          script_name: string | null
          script_type: string | null
          section_play_count: number | null
          total_seconds: number | null
          won_events: number | null
        }
        Relationships: [
          {
            foreignKeyName: "call_script_section_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_section_events_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
        ]
      }
      v_script_coach_analytics: {
        Row: {
          avg_seconds_to_tip: number | null
          helpful_count: number | null
          helpful_rate_pct: number | null
          infos: number | null
          lost_deals: number | null
          not_helpful_count: number | null
          opportunities: number | null
          organization_id: string | null
          rated_count: number | null
          run_count: number | null
          script_id: string | null
          script_name: string | null
          script_type: string | null
          tip_count: number | null
          tips_per_run: number | null
          version_no: number | null
          warnings: number | null
          win_rate_pct: number | null
          won_deals: number | null
        }
        Relationships: []
      }
      v_script_coach_section_heatmap: {
        Row: {
          avg_seconds_to_tip: number | null
          helpful_count: number | null
          helpful_rate_pct: number | null
          infos: number | null
          not_helpful_count: number | null
          opportunities: number | null
          organization_id: string | null
          rated_count: number | null
          script_id: string | null
          section_id: string | null
          section_title: string | null
          tip_count: number | null
          version_no: number | null
          warnings: number | null
        }
        Relationships: []
      }
      v_script_coach_timeline: {
        Row: {
          day: string | null
          helpful_count: number | null
          helpful_rate_pct: number | null
          not_helpful_count: number | null
          organization_id: string | null
          rated_count: number | null
          script_id: string | null
          tip_count: number | null
          version_no: number | null
        }
        Relationships: []
      }
      v_script_section_breakdown: {
        Row: {
          avg_duration_sec: number | null
          organization_id: string | null
          plays: number | null
          quick_exits: number | null
          script_id: string | null
          section_id: string | null
          section_title: string | null
          version_no: number | null
        }
        Relationships: [
          {
            foreignKeyName: "call_script_section_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_section_events_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
        ]
      }
      v_script_version_comparison: {
        Row: {
          auto_jumps: number | null
          avg_section_duration_sec: number | null
          distinct_deals: number | null
          manual_jumps: number | null
          organization_id: string | null
          run_count: number | null
          script_id: string | null
          total_seconds: number | null
          version_no: number | null
          win_rate_pct: number | null
        }
        Relationships: [
          {
            foreignKeyName: "call_script_section_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_script_section_events_script_id_fkey"
            columns: ["script_id"]
            isOneToOne: false
            referencedRelation: "call_scripts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      api_rate_limit_check: {
        Args: { _client_id: string; _limit: number }
        Returns: boolean
      }
      assert_org_permission: {
        Args: { _org_id: string; _perm?: string; _user_id: string }
        Returns: boolean
      }
      bump_client_error_rate: {
        Args: { _fp: string; _limit: number }
        Returns: number
      }
      can_access_recording: {
        Args: { _recording_id: string }
        Returns: boolean
      }
      cleanup_expired_recordings: { Args: never; Returns: undefined }
      cleanup_expired_webauthn_challenges: { Args: never; Returns: undefined }
      complete_device_pairing: {
        Args: {
          _device_identifier?: string
          _device_name?: string
          _notification_permission_status?: string
          _pairing_token: string
          _platform?: string
          _push_token?: string
          _user_agent?: string
        }
        Returns: Json
      }
      create_device_pairing_session: {
        Args: { _device_label?: string; _target_user_id?: string }
        Returns: Json
      }
      create_device_pairing_token: {
        Args: { _device_name_hint?: string; _target_user_id?: string }
        Returns: Json
      }
      create_notification: {
        Args: {
          _body: string
          _entity_id: string
          _entity_type: string
          _link: string
          _org: string
          _title: string
          _type: Database["public"]["Enums"]["notification_type"]
          _user: string
        }
        Returns: string
      }
      current_org_id: { Args: never; Returns: string }
      decrypt_api_key: {
        Args: { enc_key: string; encryption_key: string }
        Returns: string
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      emit_event: {
        Args: { _event_type: string; _organization_id: string; _payload: Json }
        Returns: number
      }
      encrypt_api_key: {
        Args: { encryption_key: string; plain_key: string }
        Returns: string
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      ensure_default_score_scales: {
        Args: { _org: string }
        Returns: undefined
      }
      evaluate_scoring_rule: {
        Args: {
          _contact: Database["public"]["Tables"]["contacts"]["Row"]
          _deal: Database["public"]["Tables"]["deals"]["Row"]
          _rule: Database["public"]["Tables"]["scoring_rules"]["Row"]
        }
        Returns: boolean
      }
      expire_scale_trial_if_due: {
        Args: { _org_id: string }
        Returns: {
          ai_feature_flags: Json
          billing_cycle: Database["public"]["Enums"]["billing_cycle"] | null
          created_at: string
          current_plan: Database["public"]["Enums"]["plan_tier"] | null
          domain: string | null
          id: string
          industry: string | null
          is_internal_eskalator: boolean
          logo_url: string | null
          main_topic: string | null
          name: string
          onboarding_completed_at: string | null
          plan_started_at: string | null
          pre_trial_plan: Database["public"]["Enums"]["plan_tier"] | null
          pre_trial_seat_limit_override: number | null
          primary_color: string | null
          products: Json
          seat_limit_override: number | null
          secondary_color: string | null
          sender_email: string | null
          slug: string
          smtp_from_email: string | null
          smtp_host: string | null
          smtp_password_encrypted: string | null
          smtp_port: number | null
          smtp_use_tls: boolean
          smtp_username: string | null
          target_audience: string | null
          tone_profile: Json
          trial_card_brand: string | null
          trial_card_exp: string | null
          trial_card_holder: string | null
          trial_card_last4: string | null
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expire_stale_device_pairing_sessions: { Args: never; Returns: number }
      get_device_pairing_session_status: {
        Args: { _session_id: string }
        Returns: Json
      }
      get_open_pipeline_value: { Args: { _org_id: string }; Returns: number }
      get_org_central_from_number: {
        Args: never
        Returns: {
          central_from_allow_user_override: boolean
          central_from_enabled: boolean
          central_from_label: string
          central_from_number: string
          is_active: boolean
          organization_id: string
          provider: string
        }[]
      }
      get_org_trial_card: {
        Args: { _org_id: string }
        Returns: {
          trial_card_brand: string
          trial_card_exp: string
          trial_card_holder: string
          trial_card_last4: string
        }[]
      }
      grant_eskalator_full_access: {
        Args: { _org_id: string }
        Returns: undefined
      }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      has_permission: {
        Args: { _org_id: string; _perm: string }
        Returns: boolean
      }
      increment_playbook_entry_usage: {
        Args: { _entry_id: string }
        Returns: undefined
      }
      is_demo_user: { Args: { _user_id: string }; Returns: boolean }
      is_org_coach: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      is_org_member: { Args: { _org_id: string }; Returns: boolean }
      is_team_lead_for: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      normalize_email: { Args: { _e: string }; Returns: string }
      normalize_phone: { Args: { _p: string }; Returns: string }
      org_is_in_trial: { Args: { _org_id: string }; Returns: boolean }
      org_marketing_analytics_tier: {
        Args: { _org_id: string }
        Returns: string
      }
      org_plan_seat_limit: {
        Args: { _plan: Database["public"]["Enums"]["plan_tier"] }
        Returns: number
      }
      org_seat_limit: { Args: { _org_id: string }; Returns: number }
      org_seats_available: { Args: { _org_id: string }; Returns: number }
      org_seats_used: { Args: { _org_id: string }; Returns: number }
      payment_installments_mark_overdue: { Args: never; Returns: number }
      provision_new_instance: {
        Args: {
          p_admin_email: string
          p_name: string
          p_primary_color?: string
          p_secondary_color?: string
          p_slug: string
        }
        Returns: string
      }
      rate_playbook_entry: {
        Args: { _entry_id: string; _helpful: boolean }
        Returns: undefined
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      recalculate_lead_score: { Args: { _case_id: string }; Returns: number }
      recalculate_org_lead_scores: {
        Args: { _org_id: string }
        Returns: number
      }
      redeem_device_pairing_token: {
        Args: {
          _device_name: string
          _phone_number?: string
          _platform?: string
          _token: string
          _user_agent?: string
        }
        Returns: Json
      }
      refresh_module_status: { Args: { _org_id: string }; Returns: undefined }
      reset_demo_environment: { Args: { p_org_id: string }; Returns: Json }
      revoke_paired_device: {
        Args: { _action?: string; _device_id: string }
        Returns: Json
      }
      seed_default_playbook: { Args: { _org_id: string }; Returns: string }
      seed_standard_roles: { Args: { _org_id: string }; Returns: undefined }
      start_scale_trial: {
        Args: {
          _card_brand: string
          _card_exp: string
          _card_holder: string
          _card_last4: string
          _org_id: string
        }
        Returns: {
          ai_feature_flags: Json
          billing_cycle: Database["public"]["Enums"]["billing_cycle"] | null
          created_at: string
          current_plan: Database["public"]["Enums"]["plan_tier"] | null
          domain: string | null
          id: string
          industry: string | null
          is_internal_eskalator: boolean
          logo_url: string | null
          main_topic: string | null
          name: string
          onboarding_completed_at: string | null
          plan_started_at: string | null
          pre_trial_plan: Database["public"]["Enums"]["plan_tier"] | null
          pre_trial_seat_limit_override: number | null
          primary_color: string | null
          products: Json
          seat_limit_override: number | null
          secondary_color: string | null
          sender_email: string | null
          slug: string
          smtp_from_email: string | null
          smtp_host: string | null
          smtp_password_encrypted: string | null
          smtp_port: number | null
          smtp_use_tls: boolean
          smtp_username: string | null
          target_audience: string | null
          tone_profile: Json
          trial_card_brand: string | null
          trial_card_exp: string | null
          trial_card_holder: string | null
          trial_card_last4: string | null
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_can_use_script: { Args: { _script_id: string }; Returns: boolean }
      verify_api_key: {
        Args: { _key: string }
        Returns: {
          api_client_id: string
          organization_id: string
          scopes: Json
        }[]
      }
    }
    Enums: {
      addon_key:
        | "marketing_analytics"
        | "call_intelligence"
        | "live_call_coach"
        | "offline_coaching"
      addon_status: "pending" | "active" | "cancelled"
      addon_tier: "basis" | "erweitert" | "voll"
      api_direction: "inbound" | "outbound"
      billing_cycle: "monthly" | "annual"
      calendly_match_status: "matched" | "unmatched" | "duplicate" | "error"
      call_type: "opening" | "setting" | "closing"
      changelog_category: "security" | "feature" | "improvement" | "fix"
      custom_field_entity: "deal" | "contact"
      custom_field_type:
        | "text"
        | "textarea"
        | "number"
        | "date"
        | "datetime"
        | "boolean"
        | "select"
        | "multi_select"
        | "email"
        | "phone"
        | "url"
        | "currency"
      deal_status: "open" | "won" | "lost" | "disqualified" | "archived"
      import_entity:
        | "leads"
        | "deals"
        | "activities"
        | "tasks"
        | "notes"
        | "companies"
        | "users"
      import_job_status:
        | "draft"
        | "uploaded"
        | "mapped"
        | "validated"
        | "running"
        | "completed"
        | "failed"
        | "rolled_back"
      lead_source_type:
        | "website_form"
        | "calendly"
        | "api_push"
        | "google_ads"
        | "meta_ads"
        | "manual"
        | "csv_import"
        | "other"
      member_status: "active" | "invited" | "disabled" | "pending"
      module_health: "healthy" | "warning" | "critical" | "unknown" | "disabled"
      note_visibility: "normal" | "sensitive" | "admin_only"
      notification_type:
        | "lead_assigned"
        | "task_assigned"
        | "deal_won"
        | "deal_lost"
        | "deal_stage_changed"
        | "system"
      payment_funding_source: "self_pay" | "funding_grant" | "mixed"
      payment_installment_status:
        | "scheduled"
        | "invoiced"
        | "paid"
        | "overdue"
        | "canceled"
      payment_plan_status: "draft" | "active" | "completed" | "canceled"
      payment_plan_type:
        | "full_on_signature"
        | "full_on_funding_decision"
        | "installments"
        | "custom"
      plan_change_status: "pending" | "approved" | "rejected" | "cancelled"
      plan_tier: "starter" | "pro" | "scale" | "enterprise"
      recording_mode: "off" | "optional" | "required"
      recording_status:
        | "pending"
        | "uploaded"
        | "transcribed"
        | "analyzed"
        | "failed"
        | "expired"
      score_label: "cold" | "warm" | "hot" | "critical"
      task_priority: "low" | "medium" | "high" | "critical"
      task_status:
        | "open"
        | "done"
        | "overdue"
        | "canceled"
        | "in_progress"
        | "cancelled"
      task_type:
        | "call"
        | "follow_up"
        | "email"
        | "review"
        | "admin"
        | "other"
        | "appointment"
      urgency_level: "low" | "medium" | "high" | "critical"
      webhook_status: "pending" | "success" | "failed" | "retrying"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      addon_key: [
        "marketing_analytics",
        "call_intelligence",
        "live_call_coach",
        "offline_coaching",
      ],
      addon_status: ["pending", "active", "cancelled"],
      addon_tier: ["basis", "erweitert", "voll"],
      api_direction: ["inbound", "outbound"],
      billing_cycle: ["monthly", "annual"],
      calendly_match_status: ["matched", "unmatched", "duplicate", "error"],
      call_type: ["opening", "setting", "closing"],
      changelog_category: ["security", "feature", "improvement", "fix"],
      custom_field_entity: ["deal", "contact"],
      custom_field_type: [
        "text",
        "textarea",
        "number",
        "date",
        "datetime",
        "boolean",
        "select",
        "multi_select",
        "email",
        "phone",
        "url",
        "currency",
      ],
      deal_status: ["open", "won", "lost", "disqualified", "archived"],
      import_entity: [
        "leads",
        "deals",
        "activities",
        "tasks",
        "notes",
        "companies",
        "users",
      ],
      import_job_status: [
        "draft",
        "uploaded",
        "mapped",
        "validated",
        "running",
        "completed",
        "failed",
        "rolled_back",
      ],
      lead_source_type: [
        "website_form",
        "calendly",
        "api_push",
        "google_ads",
        "meta_ads",
        "manual",
        "csv_import",
        "other",
      ],
      member_status: ["active", "invited", "disabled", "pending"],
      module_health: ["healthy", "warning", "critical", "unknown", "disabled"],
      note_visibility: ["normal", "sensitive", "admin_only"],
      notification_type: [
        "lead_assigned",
        "task_assigned",
        "deal_won",
        "deal_lost",
        "deal_stage_changed",
        "system",
      ],
      payment_funding_source: ["self_pay", "funding_grant", "mixed"],
      payment_installment_status: [
        "scheduled",
        "invoiced",
        "paid",
        "overdue",
        "canceled",
      ],
      payment_plan_status: ["draft", "active", "completed", "canceled"],
      payment_plan_type: [
        "full_on_signature",
        "full_on_funding_decision",
        "installments",
        "custom",
      ],
      plan_change_status: ["pending", "approved", "rejected", "cancelled"],
      plan_tier: ["starter", "pro", "scale", "enterprise"],
      recording_mode: ["off", "optional", "required"],
      recording_status: [
        "pending",
        "uploaded",
        "transcribed",
        "analyzed",
        "failed",
        "expired",
      ],
      score_label: ["cold", "warm", "hot", "critical"],
      task_priority: ["low", "medium", "high", "critical"],
      task_status: [
        "open",
        "done",
        "overdue",
        "canceled",
        "in_progress",
        "cancelled",
      ],
      task_type: [
        "call",
        "follow_up",
        "email",
        "review",
        "admin",
        "other",
        "appointment",
      ],
      urgency_level: ["low", "medium", "high", "critical"],
      webhook_status: ["pending", "success", "failed", "retrying"],
    },
  },
} as const
