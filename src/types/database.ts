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
      assignment_rule_members: {
        Row: {
          company_id: string
          rule_id: string
          user_id: string
          weight: number
        }
        Insert: {
          company_id: string
          rule_id: string
          user_id: string
          weight?: number
        }
        Update: {
          company_id?: string
          rule_id?: string
          user_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "assignment_rule_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_rule_members_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "assignment_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_rule_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_rules: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_default: boolean
          name: string
          strategy: Database["public"]["Enums"]["lead_assignment_strategy"]
          turn_cursor: number
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          strategy?: Database["public"]["Enums"]["lead_assignment_strategy"]
          turn_cursor?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          strategy?: Database["public"]["Enums"]["lead_assignment_strategy"]
          turn_cursor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_rules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_cache: {
        Row: {
          answer: string
          article_ids: string[]
          created_at: string
          embedding: string
          expires_at: string
          hits: number
          id: string
          question: string
          scope_key: string
          sources: Json
        }
        Insert: {
          answer: string
          article_ids?: string[]
          created_at?: string
          embedding: string
          expires_at?: string
          hits?: number
          id?: string
          question: string
          scope_key: string
          sources?: Json
        }
        Update: {
          answer?: string
          article_ids?: string[]
          created_at?: string
          embedding?: string
          expires_at?: string
          hits?: number
          id?: string
          question?: string
          scope_key?: string
          sources?: Json
        }
        Relationships: []
      }
      assistant_gaps: {
        Row: {
          cluster_id: string | null
          company_id: string | null
          created_at: string
          embedding: string | null
          hits: number
          id: string
          question: string
          resolved_article_id: string | null
          role: Database["public"]["Enums"]["user_role"] | null
          status: Database["public"]["Enums"]["assistant_gap_status"]
          updated_at: string
        }
        Insert: {
          cluster_id?: string | null
          company_id?: string | null
          created_at?: string
          embedding?: string | null
          hits?: number
          id?: string
          question: string
          resolved_article_id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
          status?: Database["public"]["Enums"]["assistant_gap_status"]
          updated_at?: string
        }
        Update: {
          cluster_id?: string | null
          company_id?: string | null
          created_at?: string
          embedding?: string | null
          hits?: number
          id?: string
          question?: string
          resolved_article_id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
          status?: Database["public"]["Enums"]["assistant_gap_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_gaps_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_gaps_resolved_article_id_fkey"
            columns: ["resolved_article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_messages: {
        Row: {
          chunk_ids: string[]
          content: string
          created_at: string
          feedback: number | null
          feedback_note: string | null
          id: string
          latency_ms: number | null
          role: string
          route: string | null
          thread_id: string
          tokens_in: number | null
          tokens_out: number | null
          tool_calls: Json
        }
        Insert: {
          chunk_ids?: string[]
          content: string
          created_at?: string
          feedback?: number | null
          feedback_note?: string | null
          id?: string
          latency_ms?: number | null
          role: string
          route?: string | null
          thread_id: string
          tokens_in?: number | null
          tokens_out?: number | null
          tool_calls?: Json
        }
        Update: {
          chunk_ids?: string[]
          content?: string
          created_at?: string
          feedback?: number | null
          feedback_note?: string | null
          id?: string
          latency_ms?: number | null
          role?: string
          route?: string | null
          thread_id?: string
          tokens_in?: number | null
          tokens_out?: number | null
          tool_calls?: Json
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "assistant_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_reports: {
        Row: {
          company_id: string | null
          created_at: string
          expected: string | null
          id: string
          resolution_note: string | null
          role: Database["public"]["Enums"]["user_role"] | null
          route: string | null
          status: Database["public"]["Enums"]["assistant_report_status"]
          thread_id: string | null
          updated_at: string
          user_agent: string | null
          user_id: string | null
          what_happened: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          expected?: string | null
          id?: string
          resolution_note?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
          route?: string | null
          status?: Database["public"]["Enums"]["assistant_report_status"]
          thread_id?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string | null
          what_happened: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          expected?: string | null
          id?: string
          resolution_note?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
          route?: string | null
          status?: Database["public"]["Enums"]["assistant_report_status"]
          thread_id?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string | null
          what_happened?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_reports_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "assistant_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_threads: {
        Row: {
          company_id: string | null
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_threads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_threads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_configs: {
        Row: {
          branch_id: string
          company_id: string
          created_at: string
          enabled: boolean
          free_answer: boolean
          greeting_name: string | null
          id: string
          idle_trigger_minutes: number | null
          knowledge: string | null
          max_answer_chars: number
          max_turns: number
          mode: Database["public"]["Enums"]["bot_mode"]
          outside_hours: boolean
          qualify: boolean
          updated_at: string
          when_nobody_active: boolean
        }
        Insert: {
          branch_id: string
          company_id: string
          created_at?: string
          enabled?: boolean
          free_answer?: boolean
          greeting_name?: string | null
          id?: string
          idle_trigger_minutes?: number | null
          knowledge?: string | null
          max_answer_chars?: number
          max_turns?: number
          mode?: Database["public"]["Enums"]["bot_mode"]
          outside_hours?: boolean
          qualify?: boolean
          updated_at?: string
          when_nobody_active?: boolean
        }
        Update: {
          branch_id?: string
          company_id?: string
          created_at?: string
          enabled?: boolean
          free_answer?: boolean
          greeting_name?: string | null
          id?: string
          idle_trigger_minutes?: number | null
          knowledge?: string | null
          max_answer_chars?: number
          max_turns?: number
          mode?: Database["public"]["Enums"]["bot_mode"]
          outside_hours?: boolean
          qualify?: boolean
          updated_at?: string
          when_nobody_active?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "bot_configs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_configs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_conversation_state: {
        Row: {
          company_id: string
          conversation_id: string
          created_at: string
          handoff_requested: boolean
          human_replied: boolean
          last_bot_reply_at: string | null
          turns_used: number
          updated_at: string
        }
        Insert: {
          company_id: string
          conversation_id: string
          created_at?: string
          handoff_requested?: boolean
          human_replied?: boolean
          last_bot_reply_at?: string | null
          turns_used?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          conversation_id?: string
          created_at?: string
          handoff_requested?: boolean
          human_replied?: boolean
          last_bot_reply_at?: string | null
          turns_used?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_conversation_state_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_conversation_state_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_intents: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          enabled: boolean
          id: string
          keywords: string[]
          label: string
          reply: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          keywords?: string[]
          label: string
          reply: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          keywords?: string[]
          label?: string
          reply?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_intents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_intents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_messages: {
        Row: {
          company_id: string
          conversation_id: string | null
          created_at: string
          id: string
          inbound_text: string | null
          intent_slug: string | null
          matched_by: string | null
          reply_sent: string | null
          was_sent: boolean
        }
        Insert: {
          company_id: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          inbound_text?: string | null
          intent_slug?: string | null
          matched_by?: string | null
          reply_sent?: string | null
          was_sent?: boolean
        }
        Update: {
          company_id?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          inbound_text?: string | null
          intent_slug?: string | null
          matched_by?: string | null
          reply_sent?: string | null
          was_sent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "bot_messages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_product_types: {
        Row: {
          branch_id: string
          created_at: string
          product_type_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          product_type_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          product_type_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_product_types_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_product_types_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_requests: {
        Row: {
          address: string | null
          city: string | null
          company_id: string
          created_at: string
          created_branch_id: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          requested_by: string | null
          status: Database["public"]["Enums"]["branch_request_status"]
          updated_at: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          company_id: string
          created_at?: string
          created_branch_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          requested_by?: string | null
          status?: Database["public"]["Enums"]["branch_request_status"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          company_id?: string
          created_at?: string
          created_branch_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          requested_by?: string | null
          status?: Database["public"]["Enums"]["branch_request_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_requests_created_branch_id_fkey"
            columns: ["created_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          phone: string | null
          status: Database["public"]["Enums"]["branch_status"]
          updated_at: string
        }
        Insert: {
          address?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          status?: Database["public"]["Enums"]["branch_status"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["branch_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_branches: {
        Row: {
          branch_id: string
          campaign_id: string
          company_id: string
        }
        Insert: {
          branch_id: string
          campaign_id: string
          company_id: string
        }
        Update: {
          branch_id?: string
          campaign_id?: string
          company_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_branches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_branches_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          origin: Database["public"]["Enums"]["campaign_origin"]
          origin_other: string | null
          product_type_id: string | null
          status: Database["public"]["Enums"]["campaign_status"]
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          origin: Database["public"]["Enums"]["campaign_origin"]
          origin_other?: string | null
          product_type_id?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          origin?: Database["public"]["Enums"]["campaign_origin"]
          origin_other?: string | null
          product_type_id?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      car_catalog: {
        Row: {
          brand: string
          created_at: string
          first_seen_at: string
          id: string
          last_seen_at: string
          model: string
          origin: string | null
          source: string
          updated_at: string
        }
        Insert: {
          brand: string
          created_at?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          model: string
          origin?: string | null
          source?: string
          updated_at?: string
        }
        Update: {
          brand?: string
          created_at?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          model?: string
          origin?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      commercial_lead_notes: {
        Row: {
          author_id: string | null
          commercial_lead_id: string
          content: string
          created_at: string
          id: string
        }
        Insert: {
          author_id?: string | null
          commercial_lead_id: string
          content: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string | null
          commercial_lead_id?: string
          content?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commercial_lead_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_lead_notes_commercial_lead_id_fkey"
            columns: ["commercial_lead_id"]
            isOneToOne: false
            referencedRelation: "commercial_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      commercial_leads: {
        Row: {
          assigned_to: string | null
          company_name: string | null
          created_at: string
          email: string
          first_name: string
          id: string
          landing_url: string | null
          last_name: string | null
          message: string | null
          phone: string | null
          referrer: string | null
          status: Database["public"]["Enums"]["commercial_lead_status"]
          team_size: string | null
          updated_at: string
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        Insert: {
          assigned_to?: string | null
          company_name?: string | null
          created_at?: string
          email: string
          first_name: string
          id?: string
          landing_url?: string | null
          last_name?: string | null
          message?: string | null
          phone?: string | null
          referrer?: string | null
          status?: Database["public"]["Enums"]["commercial_lead_status"]
          team_size?: string | null
          updated_at?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          assigned_to?: string | null
          company_name?: string | null
          created_at?: string
          email?: string
          first_name?: string
          id?: string
          landing_url?: string | null
          last_name?: string | null
          message?: string | null
          phone?: string | null
          referrer?: string | null
          status?: Database["public"]["Enums"]["commercial_lead_status"]
          team_size?: string | null
          updated_at?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commercial_leads_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          country: string | null
          created_at: string
          cuit: string | null
          group_id: string | null
          id: string
          implementation_fee: number | null
          implementation_marked_by: string | null
          implementation_notes: string | null
          implementation_paid_at: string | null
          inbox_hours_days: number[] | null
          inbox_hours_enabled: boolean
          inbox_hours_end: string | null
          inbox_hours_start: string | null
          inbox_max_open_per_vendor: number | null
          inbox_tz: string
          legal_name: string | null
          logo_url: string | null
          monthly_price: number | null
          motorbox_dealer_id: string | null
          motorbox_enabled_at: string | null
          name: string
          phone: string | null
          plan: Database["public"]["Enums"]["company_plan"] | null
          quote_hide_name: boolean
          quote_legal_text: string | null
          status: Database["public"]["Enums"]["company_status"]
          subscription_ends_at: string | null
          subscription_starts_at: string | null
          updated_at: string
          zernio_profile_id: string | null
        }
        Insert: {
          address?: string | null
          country?: string | null
          created_at?: string
          cuit?: string | null
          group_id?: string | null
          id?: string
          implementation_fee?: number | null
          implementation_marked_by?: string | null
          implementation_notes?: string | null
          implementation_paid_at?: string | null
          inbox_hours_days?: number[] | null
          inbox_hours_enabled?: boolean
          inbox_hours_end?: string | null
          inbox_hours_start?: string | null
          inbox_max_open_per_vendor?: number | null
          inbox_tz?: string
          legal_name?: string | null
          logo_url?: string | null
          monthly_price?: number | null
          motorbox_dealer_id?: string | null
          motorbox_enabled_at?: string | null
          name: string
          phone?: string | null
          plan?: Database["public"]["Enums"]["company_plan"] | null
          quote_hide_name?: boolean
          quote_legal_text?: string | null
          status?: Database["public"]["Enums"]["company_status"]
          subscription_ends_at?: string | null
          subscription_starts_at?: string | null
          updated_at?: string
          zernio_profile_id?: string | null
        }
        Update: {
          address?: string | null
          country?: string | null
          created_at?: string
          cuit?: string | null
          group_id?: string | null
          id?: string
          implementation_fee?: number | null
          implementation_marked_by?: string | null
          implementation_notes?: string | null
          implementation_paid_at?: string | null
          inbox_hours_days?: number[] | null
          inbox_hours_enabled?: boolean
          inbox_hours_end?: string | null
          inbox_hours_start?: string | null
          inbox_max_open_per_vendor?: number | null
          inbox_tz?: string
          legal_name?: string | null
          logo_url?: string | null
          monthly_price?: number | null
          motorbox_dealer_id?: string | null
          motorbox_enabled_at?: string | null
          name?: string
          phone?: string | null
          plan?: Database["public"]["Enums"]["company_plan"] | null
          quote_hide_name?: boolean
          quote_legal_text?: string | null
          status?: Database["public"]["Enums"]["company_status"]
          subscription_ends_at?: string | null
          subscription_starts_at?: string | null
          updated_at?: string
          zernio_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_implementation_marked_by_fkey"
            columns: ["implementation_marked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          assigned_user_id: string | null
          attribution: Json
          branch_id: string | null
          channel_id: string
          claimed_at: string | null
          company_id: string
          created_at: string
          id: string
          last_inbound_at: string | null
          last_message_preview: string | null
          last_outbound_at: string | null
          lead_id: string | null
          participant_bsuid: string | null
          participant_handle: string | null
          participant_name: string | null
          participant_phone_e164: string | null
          participant_photo_url: string | null
          platform: Database["public"]["Enums"]["channel_platform"]
          status: Database["public"]["Enums"]["conversation_status"]
          unread_count: number
          updated_at: string
          window_expires_at: string | null
          zernio_contact_id: string | null
          zernio_conversation_id: string
        }
        Insert: {
          assigned_user_id?: string | null
          attribution?: Json
          branch_id?: string | null
          channel_id: string
          claimed_at?: string | null
          company_id: string
          created_at?: string
          id?: string
          last_inbound_at?: string | null
          last_message_preview?: string | null
          last_outbound_at?: string | null
          lead_id?: string | null
          participant_bsuid?: string | null
          participant_handle?: string | null
          participant_name?: string | null
          participant_phone_e164?: string | null
          participant_photo_url?: string | null
          platform: Database["public"]["Enums"]["channel_platform"]
          status?: Database["public"]["Enums"]["conversation_status"]
          unread_count?: number
          updated_at?: string
          window_expires_at?: string | null
          zernio_contact_id?: string | null
          zernio_conversation_id: string
        }
        Update: {
          assigned_user_id?: string | null
          attribution?: Json
          branch_id?: string | null
          channel_id?: string
          claimed_at?: string | null
          company_id?: string
          created_at?: string
          id?: string
          last_inbound_at?: string | null
          last_message_preview?: string | null
          last_outbound_at?: string | null
          lead_id?: string | null
          participant_bsuid?: string | null
          participant_handle?: string | null
          participant_name?: string | null
          participant_phone_e164?: string | null
          participant_photo_url?: string | null
          platform?: Database["public"]["Enums"]["channel_platform"]
          status?: Database["public"]["Enums"]["conversation_status"]
          unread_count?: number
          updated_at?: string
          window_expires_at?: string | null
          zernio_contact_id?: string | null
          zernio_conversation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "messaging_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_accounts: {
        Row: {
          active: boolean
          branch_id: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          locked_until: string | null
          name: string
          notes: string | null
          opening_ars: number
          opening_date: string
          opening_usd: number
          responsible_id: string | null
          sort: number
          updated_at: string
          visibility: string
        }
        Insert: {
          active?: boolean
          branch_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          kind?: string
          locked_until?: string | null
          name: string
          notes?: string | null
          opening_ars?: number
          opening_date?: string
          opening_usd?: number
          responsible_id?: string | null
          sort?: number
          updated_at?: string
          visibility?: string
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          locked_until?: string | null
          name?: string
          notes?: string | null
          opening_ars?: number
          opening_date?: string
          opening_usd?: number
          responsible_id?: string | null
          sort?: number
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_accounts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_accounts_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          branch_id: string | null
          changes: Json | null
          company_id: string
          created_at: string
          id: number
          reason: string | null
          record_id: string
          table_name: string
          unit_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          branch_id?: string | null
          changes?: Json | null
          company_id: string
          created_at?: string
          id?: number
          reason?: string | null
          record_id: string
          table_name: string
          unit_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          branch_id?: string | null
          changes?: Json | null
          company_id?: string
          created_at?: string
          id?: number
          reason?: string | null
          record_id?: string
          table_name?: string
          unit_id?: string | null
        }
        Relationships: []
      }
      fin_checklist_items: {
        Row: {
          active: boolean
          company_id: string
          created_at: string
          id: string
          label: string
          sort: number
        }
        Insert: {
          active?: boolean
          company_id: string
          created_at?: string
          id?: string
          label: string
          sort?: number
        }
        Update: {
          active?: boolean
          company_id?: string
          created_at?: string
          id?: string
          label?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_checklist_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_dues: {
        Row: {
          amount: number
          branch_id: string | null
          cancelled_at: string | null
          capital: number | null
          company_id: string
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          direction: string
          due_date: string | null
          edit_reason: string | null
          financed: boolean
          id: string
          installment_no: number | null
          interest: number | null
          loan_id: string | null
          paid_amount: number
          paid_at: string | null
          settled_outside_at: string | null
          source: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          branch_id?: string | null
          cancelled_at?: string | null
          capital?: number | null
          company_id: string
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          direction: string
          due_date?: string | null
          edit_reason?: string | null
          financed?: boolean
          id?: string
          installment_no?: number | null
          interest?: number | null
          loan_id?: string | null
          paid_amount?: number
          paid_at?: string | null
          settled_outside_at?: string | null
          source: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          cancelled_at?: string | null
          capital?: number | null
          company_id?: string
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          direction?: string
          due_date?: string | null
          edit_reason?: string | null
          financed?: boolean
          id?: string
          installment_no?: number | null
          interest?: number | null
          loan_id?: string | null
          paid_amount?: number
          paid_at?: string | null
          settled_outside_at?: string | null
          source?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_dues_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_dues_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_dues_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_dues_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "fin_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_dues_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_expenses: {
        Row: {
          amount: number
          branch_id: string | null
          category: string
          charged_to_owner: boolean
          company_id: string
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          due_date: string | null
          edit_reason: string | null
          expense_date: string
          frequency: string | null
          id: string
          kind: string
          paid_amount: number
          paid_at: string | null
          settled_outside_at: string | null
          supplier_id: string | null
          unit_id: string | null
          updated_at: string
          usd_rate: number | null
        }
        Insert: {
          amount: number
          branch_id?: string | null
          category: string
          charged_to_owner?: boolean
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          due_date?: string | null
          edit_reason?: string | null
          expense_date?: string
          frequency?: string | null
          id?: string
          kind: string
          paid_amount?: number
          paid_at?: string | null
          settled_outside_at?: string | null
          supplier_id?: string | null
          unit_id?: string | null
          updated_at?: string
          usd_rate?: number | null
        }
        Update: {
          amount?: number
          branch_id?: string | null
          category?: string
          charged_to_owner?: boolean
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          due_date?: string | null
          edit_reason?: string | null
          expense_date?: string
          frequency?: string | null
          id?: string
          kind?: string
          paid_amount?: number
          paid_at?: string | null
          settled_outside_at?: string | null
          supplier_id?: string | null
          unit_id?: string | null
          updated_at?: string
          usd_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_expenses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_expenses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "fin_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_expenses_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_files: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          doc_type: string | null
          entity_id: string
          entity_type: string
          id: string
          is_cover: boolean
          kind: string
          mime_type: string | null
          path: string
          restricted: boolean
          size_bytes: number | null
          sort: number
          title: string | null
          unit_id: string | null
        }
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          entity_id: string
          entity_type: string
          id?: string
          is_cover?: boolean
          kind: string
          mime_type?: string | null
          path: string
          restricted?: boolean
          size_bytes?: number | null
          sort?: number
          title?: string | null
          unit_id?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          is_cover?: boolean
          kind?: string
          mime_type?: string | null
          path?: string
          restricted?: boolean
          size_bytes?: number | null
          sort?: number
          title?: string | null
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_files_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_files_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_files_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_files_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_loans: {
        Row: {
          annual_rate: number | null
          branch_id: string | null
          company_id: string
          counterparty: string
          created_at: string
          created_by: string | null
          currency: string
          direction: string
          edit_reason: string | null
          id: string
          installments_count: number | null
          lead_id: string | null
          notes: string | null
          principal: number
          start_date: string
          status: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          annual_rate?: number | null
          branch_id?: string | null
          company_id: string
          counterparty: string
          created_at?: string
          created_by?: string | null
          currency?: string
          direction: string
          edit_reason?: string | null
          id?: string
          installments_count?: number | null
          lead_id?: string | null
          notes?: string | null
          principal: number
          start_date?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          annual_rate?: number | null
          branch_id?: string | null
          company_id?: string
          counterparty?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          direction?: string
          edit_reason?: string | null
          id?: string
          installments_count?: number | null
          lead_id?: string | null
          notes?: string | null
          principal?: number
          start_date?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_loans_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_loans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_loans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_loans_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_loans_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_movements: {
        Row: {
          account_id: string | null
          amount: number
          branch_id: string | null
          cash_date: string
          category: string
          company_id: string
          concept: string | null
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: string
          direction: string
          due_id: string | null
          edit_reason: string | null
          expense_id: string | null
          id: string
          loan_id: string | null
          method: string
          notes: string | null
          op_date: string
          reconciled_at: string | null
          reconciled_by: string | null
          reverses_id: string | null
          supplier_id: string | null
          trade_in_unit_id: string | null
          transfer_group: string | null
          unit_id: string | null
          updated_at: string
          usd_rate: number | null
        }
        Insert: {
          account_id?: string | null
          amount: number
          branch_id?: string | null
          cash_date?: string
          category: string
          company_id: string
          concept?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          direction: string
          due_id?: string | null
          edit_reason?: string | null
          expense_id?: string | null
          id?: string
          loan_id?: string | null
          method?: string
          notes?: string | null
          op_date?: string
          reconciled_at?: string | null
          reconciled_by?: string | null
          reverses_id?: string | null
          supplier_id?: string | null
          trade_in_unit_id?: string | null
          transfer_group?: string | null
          unit_id?: string | null
          updated_at?: string
          usd_rate?: number | null
        }
        Update: {
          account_id?: string | null
          amount?: number
          branch_id?: string | null
          cash_date?: string
          category?: string
          company_id?: string
          concept?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          direction?: string
          due_id?: string | null
          edit_reason?: string | null
          expense_id?: string | null
          id?: string
          loan_id?: string | null
          method?: string
          notes?: string | null
          op_date?: string
          reconciled_at?: string | null
          reconciled_by?: string | null
          reverses_id?: string | null
          supplier_id?: string | null
          trade_in_unit_id?: string | null
          transfer_group?: string | null
          unit_id?: string | null
          updated_at?: string
          usd_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_movements_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "fin_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_due_id_fkey"
            columns: ["due_id"]
            isOneToOne: false
            referencedRelation: "fin_dues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "fin_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "fin_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_reconciled_by_fkey"
            columns: ["reconciled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: true
            referencedRelation: "fin_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "fin_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_trade_in_unit_id_fkey"
            columns: ["trade_in_unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_movements_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_rates: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          rate_date: string
          source: string | null
          usd_rate: number
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          rate_date: string
          source?: string | null
          usd_rate: number
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          rate_date?: string
          source?: string | null
          usd_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_suppliers: {
        Row: {
          active: boolean
          address: string | null
          bank_info: string | null
          category: string
          company_id: string
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          tax_id: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          address?: string | null
          bank_info?: string | null
          category?: string
          company_id: string
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          tax_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          bank_info?: string | null
          category?: string
          company_id?: string
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          tax_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_suppliers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      group_admin_state: {
        Row: {
          active_company_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          active_company_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active_company_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_admin_state_active_company_id_fkey"
            columns: ["active_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_admin_state_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          billing_contact_name: string | null
          billing_email: string | null
          created_at: string
          cuit: string | null
          id: string
          legal_name: string | null
          monthly_price: number
          name: string
          notes: string | null
          status: Database["public"]["Enums"]["company_status"]
          subscription_ends_at: string | null
          subscription_starts_at: string | null
          updated_at: string
        }
        Insert: {
          billing_contact_name?: string | null
          billing_email?: string | null
          created_at?: string
          cuit?: string | null
          id?: string
          legal_name?: string | null
          monthly_price?: number
          name: string
          notes?: string | null
          status?: Database["public"]["Enums"]["company_status"]
          subscription_ends_at?: string | null
          subscription_starts_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_contact_name?: string | null
          billing_email?: string | null
          created_at?: string
          cuit?: string | null
          id?: string
          legal_name?: string | null
          monthly_price?: number
          name?: string
          notes?: string | null
          status?: Database["public"]["Enums"]["company_status"]
          subscription_ends_at?: string | null
          subscription_starts_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      impersonation_log: {
        Row: {
          ended_at: string | null
          id: string
          started_at: string
          super_admin_id: string
          target_user_id: string
        }
        Insert: {
          ended_at?: string | null
          id?: string
          started_at?: string
          super_admin_id: string
          target_user_id: string
        }
        Update: {
          ended_at?: string | null
          id?: string
          started_at?: string
          super_admin_id?: string
          target_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "impersonation_log_super_admin_id_fkey"
            columns: ["super_admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "impersonation_log_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_articles: {
        Row: {
          audience_roles: Database["public"]["Enums"]["user_role"][] | null
          body_md: string
          created_at: string
          feature: string | null
          id: string
          keywords: string[]
          min_plan: Database["public"]["Enums"]["company_plan"] | null
          route_prefix: string | null
          slug: string
          source: Database["public"]["Enums"]["kb_source"]
          source_path: string | null
          summary: string | null
          title: string
          updated_at: string
          version: number
        }
        Insert: {
          audience_roles?: Database["public"]["Enums"]["user_role"][] | null
          body_md: string
          created_at?: string
          feature?: string | null
          id?: string
          keywords?: string[]
          min_plan?: Database["public"]["Enums"]["company_plan"] | null
          route_prefix?: string | null
          slug: string
          source: Database["public"]["Enums"]["kb_source"]
          source_path?: string | null
          summary?: string | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          audience_roles?: Database["public"]["Enums"]["user_role"][] | null
          body_md?: string
          created_at?: string
          feature?: string | null
          id?: string
          keywords?: string[]
          min_plan?: Database["public"]["Enums"]["company_plan"] | null
          route_prefix?: string | null
          slug?: string
          source?: Database["public"]["Enums"]["kb_source"]
          source_path?: string | null
          summary?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      kb_chunks: {
        Row: {
          article_id: string
          content: string
          content_hash: string
          created_at: string
          embedding: string | null
          fts: unknown
          heading_path: string
          id: string
          ord: number
          tokens: number
        }
        Insert: {
          article_id: string
          content: string
          content_hash: string
          created_at?: string
          embedding?: string | null
          fts?: unknown
          heading_path?: string
          id?: string
          ord: number
          tokens?: number
        }
        Update: {
          article_id?: string
          content?: string
          content_hash?: string
          created_at?: string
          embedding?: string | null
          fts?: unknown
          heading_path?: string
          id?: string
          ord?: number
          tokens?: number
        }
        Relationships: [
          {
            foreignKeyName: "kb_chunks_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_ad_form_vendors: {
        Row: {
          company_id: string
          form_id: string
          user_id: string
        }
        Insert: {
          company_id: string
          form_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          form_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_ad_form_vendors_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_form_vendors_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "lead_ad_forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_form_vendors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_ad_forms: {
        Row: {
          active: boolean
          assigned_user_id: string | null
          assignment_mode: Database["public"]["Enums"]["lead_assignment_mode"]
          assignment_rule_id: string | null
          branch_id: string | null
          campaign_id: string | null
          channel_id: string | null
          company_id: string
          created_at: string
          field_map: Json
          form_name: string | null
          id: string
          meta_form_id: string
          product_type_id: string | null
          rr_cursor: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          assigned_user_id?: string | null
          assignment_mode?: Database["public"]["Enums"]["lead_assignment_mode"]
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          channel_id?: string | null
          company_id: string
          created_at?: string
          field_map?: Json
          form_name?: string | null
          id?: string
          meta_form_id: string
          product_type_id?: string | null
          rr_cursor?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          assigned_user_id?: string | null
          assignment_mode?: Database["public"]["Enums"]["lead_assignment_mode"]
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          channel_id?: string | null
          company_id?: string
          created_at?: string
          field_map?: Json
          form_name?: string | null
          id?: string
          meta_form_id?: string
          product_type_id?: string | null
          rr_cursor?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_ad_forms_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_assignment_rule_id_fkey"
            columns: ["assignment_rule_id"]
            isOneToOne: false
            referencedRelation: "assignment_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "messaging_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ad_forms_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_ad_imports: {
        Row: {
          company_id: string
          created_at: string
          cursor: string | null
          duplicates: number
          error: string | null
          id: string
          imported: number
          meta_form_id: string
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          cursor?: string | null
          duplicates?: number
          error?: string | null
          id?: string
          imported?: number
          meta_form_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          cursor?: string | null
          duplicates?: number
          error?: string | null
          id?: string
          imported?: number
          meta_form_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_ad_imports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_capture_forms: {
        Row: {
          assignment_rule_id: string | null
          banner_url: string | null
          branch_id: string
          campaign_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          fields: Json
          id: string
          logo_url: string | null
          name: string
          primary_color: string
          product_type_id: string
          slug: string
          status: string
          submissions_count: number
          submit_label: string
          subtitle: string | null
          success_message: string
          title: string
          updated_at: string
        }
        Insert: {
          assignment_rule_id?: string | null
          banner_url?: string | null
          branch_id: string
          campaign_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          fields?: Json
          id?: string
          logo_url?: string | null
          name: string
          primary_color?: string
          product_type_id: string
          slug: string
          status?: string
          submissions_count?: number
          submit_label?: string
          subtitle?: string | null
          success_message?: string
          title?: string
          updated_at?: string
        }
        Update: {
          assignment_rule_id?: string | null
          banner_url?: string | null
          branch_id?: string
          campaign_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          fields?: Json
          id?: string
          logo_url?: string | null
          name?: string
          primary_color?: string
          product_type_id?: string
          slug?: string
          status?: string
          submissions_count?: number
          submit_label?: string
          subtitle?: string | null
          success_message?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_capture_forms_assignment_rule_id_fkey"
            columns: ["assignment_rule_id"]
            isOneToOne: false
            referencedRelation: "assignment_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_capture_forms_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_capture_forms_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_capture_forms_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_capture_forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_capture_forms_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_import_jobs: {
        Row: {
          company_id: string
          context: Json
          created_at: string
          created_by: string
          error: string | null
          file_path: string
          file_type: string
          id: string
          inserted: number
          locked_at: string | null
          mapping: Json
          processed: number
          skipped_duplicates: number
          skipped_errors: number
          status: string
          total: number
          updated_at: string
        }
        Insert: {
          company_id: string
          context: Json
          created_at?: string
          created_by: string
          error?: string | null
          file_path: string
          file_type: string
          id?: string
          inserted?: number
          locked_at?: string | null
          mapping: Json
          processed?: number
          skipped_duplicates?: number
          skipped_errors?: number
          status?: string
          total?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          context?: Json
          created_at?: string
          created_by?: string
          error?: string | null
          file_path?: string
          file_type?: string
          id?: string
          inserted?: number
          locked_at?: string | null
          mapping?: Json
          processed?: number
          skipped_duplicates?: number
          skipped_errors?: number
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_import_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_import_jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_interests: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          day: number | null
          detail: string | null
          id: string
          kind: Database["public"]["Enums"]["interest_kind"]
          lead_id: string
          month: number | null
          value: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          day?: number | null
          detail?: string | null
          id?: string
          kind: Database["public"]["Enums"]["interest_kind"]
          lead_id: string
          month?: number | null
          value: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          day?: number | null
          detail?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["interest_kind"]
          lead_id?: string
          month?: number | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_interests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_interests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_interests_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_merges: {
        Row: {
          absorbed_ids: string[]
          company_id: string
          created_at: string
          detail: Json
          id: string
          performed_by: string | null
          survivor_id: string
        }
        Insert: {
          absorbed_ids: string[]
          company_id: string
          created_at?: string
          detail?: Json
          id?: string
          performed_by?: string | null
          survivor_id: string
        }
        Update: {
          absorbed_ids?: string[]
          company_id?: string
          created_at?: string
          detail?: Json
          id?: string
          performed_by?: string | null
          survivor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_merges_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_merges_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_merges_survivor_id_fkey"
            columns: ["survivor_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_notes: {
        Row: {
          activity_type: Database["public"]["Enums"]["note_activity"] | null
          author_id: string | null
          company_id: string
          content: string
          created_at: string
          id: string
          lead_id: string
        }
        Insert: {
          activity_type?: Database["public"]["Enums"]["note_activity"] | null
          author_id?: string | null
          company_id: string
          content: string
          created_at?: string
          id?: string
          lead_id: string
        }
        Update: {
          activity_type?: Database["public"]["Enums"]["note_activity"] | null
          author_id?: string | null
          company_id?: string
          content?: string
          created_at?: string
          id?: string
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_notes_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_notes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_submissions: {
        Row: {
          campaign_id: string | null
          company_id: string
          created_at: string
          data_snapshot: Json
          id: string
          lead_id: string
          submitted_by: string | null
        }
        Insert: {
          campaign_id?: string | null
          company_id: string
          created_at?: string
          data_snapshot: Json
          id?: string
          lead_id: string
          submitted_by?: string | null
        }
        Update: {
          campaign_id?: string | null
          company_id?: string
          created_at?: string
          data_snapshot?: Json
          id?: string
          lead_id?: string
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_submissions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_submissions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_submissions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_submissions_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_tasks: {
        Row: {
          assigned_to: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          due_time: string | null
          id: string
          lead_id: string
          priority: Database["public"]["Enums"]["task_priority"]
          task_type: Database["public"]["Enums"]["task_type"]
          title: string | null
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          lead_id: string
          priority?: Database["public"]["Enums"]["task_priority"]
          task_type?: Database["public"]["Enums"]["task_type"]
          title?: string | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          due_time?: string | null
          id?: string
          lead_id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          task_type?: Database["public"]["Enums"]["task_type"]
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_vehicles: {
        Row: {
          company_id: string
          created_at: string
          id: string
          lead_id: string
          notes: string | null
          preferred_color: string | null
          stock_unit_id: string | null
          vehicle_brand: string | null
          vehicle_model: string | null
          vehicle_version: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          lead_id: string
          notes?: string | null
          preferred_color?: string | null
          stock_unit_id?: string | null
          vehicle_brand?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          lead_id?: string
          notes?: string | null
          preferred_color?: string | null
          stock_unit_id?: string | null
          vehicle_brand?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicles_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicles_stock_unit_id_fkey"
            columns: ["stock_unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          archived_at: string | null
          assigned_at: string | null
          assigned_user_id: string | null
          birth_date: string | null
          branch_id: string | null
          budget_max: number | null
          budget_min: number | null
          campaign_id: string | null
          city: string | null
          company_id: string
          created_at: string
          created_by: string | null
          declared_payment_method:
            | Database["public"]["Enums"]["lead_payment_method"]
            | null
          email: string | null
          external_id: string | null
          first_name: string | null
          has_used_car: boolean
          id: string
          initial_notes: string | null
          landing_url: string | null
          last_contacted_at: string | null
          last_managed_at: string
          last_name: string | null
          locality: string | null
          merged_into_id: string | null
          metadata: Json | null
          national_id: string | null
          phone: string | null
          phone_e164: string | null
          preferred_color: string | null
          preferred_contact_time: string | null
          product_type_id: string | null
          province: string | null
          referrer: string | null
          source: string | null
          source_created_at: string | null
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string
          temperature: Database["public"]["Enums"]["lead_temperature"] | null
          temperature_set_at: string | null
          unmanaged_since: string
          updated_at: string
          used_car_description: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          vehicle_brand: string | null
          vehicle_model: string | null
          vehicle_version: string | null
        }
        Insert: {
          archived_at?: string | null
          assigned_at?: string | null
          assigned_user_id?: string | null
          birth_date?: string | null
          branch_id?: string | null
          budget_max?: number | null
          budget_min?: number | null
          campaign_id?: string | null
          city?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          declared_payment_method?:
            | Database["public"]["Enums"]["lead_payment_method"]
            | null
          email?: string | null
          external_id?: string | null
          first_name?: string | null
          has_used_car?: boolean
          id?: string
          initial_notes?: string | null
          landing_url?: string | null
          last_contacted_at?: string | null
          last_managed_at?: string
          last_name?: string | null
          locality?: string | null
          merged_into_id?: string | null
          metadata?: Json | null
          national_id?: string | null
          phone?: string | null
          phone_e164?: string | null
          preferred_color?: string | null
          preferred_contact_time?: string | null
          product_type_id?: string | null
          province?: string | null
          referrer?: string | null
          source?: string | null
          source_created_at?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string
          temperature?: Database["public"]["Enums"]["lead_temperature"] | null
          temperature_set_at?: string | null
          unmanaged_since?: string
          updated_at?: string
          used_car_description?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          vehicle_brand?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
        }
        Update: {
          archived_at?: string | null
          assigned_at?: string | null
          assigned_user_id?: string | null
          birth_date?: string | null
          branch_id?: string | null
          budget_max?: number | null
          budget_min?: number | null
          campaign_id?: string | null
          city?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          declared_payment_method?:
            | Database["public"]["Enums"]["lead_payment_method"]
            | null
          email?: string | null
          external_id?: string | null
          first_name?: string | null
          has_used_car?: boolean
          id?: string
          initial_notes?: string | null
          landing_url?: string | null
          last_contacted_at?: string | null
          last_managed_at?: string
          last_name?: string | null
          locality?: string | null
          merged_into_id?: string | null
          metadata?: Json | null
          national_id?: string | null
          phone?: string | null
          phone_e164?: string | null
          preferred_color?: string | null
          preferred_contact_time?: string | null
          product_type_id?: string | null
          province?: string | null
          referrer?: string | null
          source?: string | null
          source_created_at?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string
          temperature?: Database["public"]["Enums"]["lead_temperature"] | null
          temperature_set_at?: string | null
          unmanaged_since?: string
          updated_at?: string
          used_car_description?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          vehicle_brand?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_assigned_user_id_fkey"
            columns: ["assigned_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      managements: {
        Row: {
          auto_assignment_enabled: boolean
          branch_id: string
          company_id: string
          created_at: string
          id: string
          manager_id: string
          product_type_id: string
          updated_at: string
        }
        Insert: {
          auto_assignment_enabled?: boolean
          branch_id: string
          company_id: string
          created_at?: string
          id?: string
          manager_id: string
          product_type_id: string
          updated_at?: string
        }
        Update: {
          auto_assignment_enabled?: boolean
          branch_id?: string
          company_id?: string
          created_at?: string
          id?: string
          manager_id?: string
          product_type_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "managements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "managements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "managements_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "managements_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          company_id: string | null
          created_at: string
          id: string
          label: string
          owner_id: string | null
          scope: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          body: string
          company_id?: string | null
          created_at?: string
          id?: string
          label: string
          owner_id?: string | null
          scope: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          body?: string
          company_id?: string | null
          created_at?: string
          id?: string
          label?: string
          owner_id?: string | null
          scope?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_templates_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          attachments: Json
          body: string | null
          company_id: string
          conversation_id: string
          created_at: string
          delivery_status: Database["public"]["Enums"]["message_delivery"]
          direction: Database["public"]["Enums"]["message_direction"]
          error_code: string | null
          error_detail: string | null
          id: string
          message_type: string
          platform_message_id: string | null
          platform_timestamp: string | null
          reply_to_message_id: string | null
          sender_type: string
          sent_by_user_id: string | null
          template_name: string | null
          zernio_message_id: string | null
        }
        Insert: {
          attachments?: Json
          body?: string | null
          company_id: string
          conversation_id: string
          created_at?: string
          delivery_status?: Database["public"]["Enums"]["message_delivery"]
          direction: Database["public"]["Enums"]["message_direction"]
          error_code?: string | null
          error_detail?: string | null
          id?: string
          message_type?: string
          platform_message_id?: string | null
          platform_timestamp?: string | null
          reply_to_message_id?: string | null
          sender_type?: string
          sent_by_user_id?: string | null
          template_name?: string | null
          zernio_message_id?: string | null
        }
        Update: {
          attachments?: Json
          body?: string | null
          company_id?: string
          conversation_id?: string
          created_at?: string
          delivery_status?: Database["public"]["Enums"]["message_delivery"]
          direction?: Database["public"]["Enums"]["message_direction"]
          error_code?: string | null
          error_detail?: string | null
          id?: string
          message_type?: string
          platform_message_id?: string | null
          platform_timestamp?: string | null
          reply_to_message_id?: string | null
          sender_type?: string
          sent_by_user_id?: string | null
          template_name?: string | null
          zernio_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sent_by_user_id_fkey"
            columns: ["sent_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messaging_channels: {
        Row: {
          assignment_rule_id: string | null
          branch_id: string | null
          campaign_id: string | null
          company_id: string
          connected_at: string | null
          connected_by: string | null
          created_at: string
          display_name: string | null
          external_ref: string | null
          health_checked_at: string | null
          id: string
          messaging_limit_tier: string | null
          metadata: Json
          name_status: string | null
          phone_e164: string | null
          photo_url: string | null
          platform: Database["public"]["Enums"]["channel_platform"]
          product_type_id: string | null
          quality_rating: string | null
          status: Database["public"]["Enums"]["channel_status"]
          updated_at: string
          zernio_account_id: string
        }
        Insert: {
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          company_id: string
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          display_name?: string | null
          external_ref?: string | null
          health_checked_at?: string | null
          id?: string
          messaging_limit_tier?: string | null
          metadata?: Json
          name_status?: string | null
          phone_e164?: string | null
          photo_url?: string | null
          platform: Database["public"]["Enums"]["channel_platform"]
          product_type_id?: string | null
          quality_rating?: string | null
          status?: Database["public"]["Enums"]["channel_status"]
          updated_at?: string
          zernio_account_id: string
        }
        Update: {
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          company_id?: string
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          display_name?: string | null
          external_ref?: string | null
          health_checked_at?: string | null
          id?: string
          messaging_limit_tier?: string | null
          metadata?: Json
          name_status?: string | null
          phone_e164?: string | null
          photo_url?: string | null
          platform?: Database["public"]["Enums"]["channel_platform"]
          product_type_id?: string | null
          quality_rating?: string | null
          status?: Database["public"]["Enums"]["channel_status"]
          updated_at?: string
          zernio_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messaging_channels_assignment_rule_id_fkey"
            columns: ["assignment_rule_id"]
            isOneToOne: false
            referencedRelation: "assignment_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messaging_channels_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messaging_channels_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messaging_channels_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messaging_channels_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messaging_channels_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      motorbox_events: {
        Row: {
          channel: string | null
          company_id: string
          created_at: string
          event_id: string
          id: string
          listing_code: string | null
          occurred_at: string
          type: string
        }
        Insert: {
          channel?: string | null
          company_id: string
          created_at?: string
          event_id: string
          id?: string
          listing_code?: string | null
          occurred_at: string
          type: string
        }
        Update: {
          channel?: string | null
          company_id?: string
          created_at?: string
          event_id?: string
          id?: string
          listing_code?: string | null
          occurred_at?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "motorbox_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          category: string
          company_id: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          category: string
          company_id: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          category?: string
          company_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prices: {
        Row: {
          brand: string
          company_id: string
          created_at: string
          currency: string
          id: string
          list_price: number
          model: string
          model_year: string | null
          notes: string | null
          product_type_id: string | null
          status: string
          updated_at: string
          version: string | null
        }
        Insert: {
          brand: string
          company_id: string
          created_at?: string
          currency?: string
          id?: string
          list_price: number
          model: string
          model_year?: string | null
          notes?: string | null
          product_type_id?: string | null
          status?: string
          updated_at?: string
          version?: string | null
        }
        Update: {
          brand?: string
          company_id?: string
          created_at?: string
          currency?: string
          id?: string
          list_price?: number
          model?: string
          model_year?: string | null
          notes?: string | null
          product_type_id?: string | null
          status?: string
          updated_at?: string
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prices_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      product_types: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          status: Database["public"]["Enums"]["product_type_status"]
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          name: string
          status?: Database["public"]["Enums"]["product_type_status"]
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          status?: Database["public"]["Enums"]["product_type_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          branch_id: string | null
          can_export_leads: boolean
          commission_conditions: string | null
          commission_percent: number | null
          company_id: string | null
          created_at: string
          first_name: string
          group_id: string | null
          id: string
          inbox_available: boolean
          inbox_available_at: string | null
          last_name: string
          manager_id: string | null
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
          status: Database["public"]["Enums"]["profile_status"]
          terms_accepted_at: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          branch_id?: string | null
          can_export_leads?: boolean
          commission_conditions?: string | null
          commission_percent?: number | null
          company_id?: string | null
          created_at?: string
          first_name?: string
          group_id?: string | null
          id: string
          inbox_available?: boolean
          inbox_available_at?: string | null
          last_name?: string
          manager_id?: string | null
          phone?: string | null
          role: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["profile_status"]
          terms_accepted_at?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          branch_id?: string | null
          can_export_leads?: boolean
          commission_conditions?: string | null
          commission_percent?: number | null
          company_id?: string | null
          created_at?: string
          first_name?: string
          group_id?: string | null
          id?: string
          inbox_available?: boolean
          inbox_available_at?: string | null
          last_name?: string
          manager_id?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["profile_status"]
          terms_accepted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          base_price: number
          client_dni: string | null
          client_email: string | null
          client_first_name: string | null
          client_last_name: string | null
          client_phone: string | null
          company_id: string
          created_at: string
          discount: number
          id: string
          lead_id: string
          modality: Database["public"]["Enums"]["quote_modality"]
          modality_data: Json
          notes: string | null
          pdf_path: string | null
          pdf_url: string | null
          sent_at: string | null
          share_token: string | null
          total: number
          total_interest: number | null
          total_to_pay: number | null
          updated_at: string
          used_car_value: number
          valid_until: string | null
          vehicle_brand: string | null
          vehicle_color: string | null
          vehicle_model: string | null
          vehicle_version: string | null
          vehicle_year: string | null
          vendor_id: string | null
        }
        Insert: {
          base_price: number
          client_dni?: string | null
          client_email?: string | null
          client_first_name?: string | null
          client_last_name?: string | null
          client_phone?: string | null
          company_id: string
          created_at?: string
          discount?: number
          id?: string
          lead_id: string
          modality: Database["public"]["Enums"]["quote_modality"]
          modality_data?: Json
          notes?: string | null
          pdf_path?: string | null
          pdf_url?: string | null
          sent_at?: string | null
          share_token?: string | null
          total: number
          total_interest?: number | null
          total_to_pay?: number | null
          updated_at?: string
          used_car_value?: number
          valid_until?: string | null
          vehicle_brand?: string | null
          vehicle_color?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
          vehicle_year?: string | null
          vendor_id?: string | null
        }
        Update: {
          base_price?: number
          client_dni?: string | null
          client_email?: string | null
          client_first_name?: string | null
          client_last_name?: string | null
          client_phone?: string | null
          company_id?: string
          created_at?: string
          discount?: number
          id?: string
          lead_id?: string
          modality?: Database["public"]["Enums"]["quote_modality"]
          modality_data?: Json
          notes?: string | null
          pdf_path?: string | null
          pdf_url?: string | null
          sent_at?: string | null
          share_token?: string | null
          total?: number
          total_interest?: number | null
          total_to_pay?: number | null
          updated_at?: string
          used_car_value?: number
          valid_until?: string | null
          vehicle_brand?: string | null
          vehicle_color?: string | null
          vehicle_model?: string | null
          vehicle_version?: string | null
          vehicle_year?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_documents: {
        Row: {
          company_id: string
          created_at: string
          file_path: string
          id: string
          kind: string
          mime_type: string | null
          sale_id: string
          title: string
          uploaded_by: string | null
        }
        Insert: {
          company_id: string
          created_at?: string
          file_path: string
          id?: string
          kind?: string
          mime_type?: string | null
          sale_id: string
          title: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          file_path?: string
          id?: string
          kind?: string
          mime_type?: string | null
          sale_id?: string
          title?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_documents_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_reviews: {
        Row: {
          action: string
          company_id: string
          created_at: string
          documentation_check: boolean | null
          general_comment: string | null
          id: string
          payment_check: boolean | null
          reason: string | null
          reviewer_id: string | null
          sale_id: string
          scoring_check: boolean | null
        }
        Insert: {
          action: string
          company_id: string
          created_at?: string
          documentation_check?: boolean | null
          general_comment?: string | null
          id?: string
          payment_check?: boolean | null
          reason?: string | null
          reviewer_id?: string | null
          sale_id: string
          scoring_check?: boolean | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          documentation_check?: boolean | null
          general_comment?: string | null
          id?: string
          payment_check?: boolean | null
          reason?: string | null
          reviewer_id?: string | null
          sale_id?: string
          scoring_check?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_reviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_reviews_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          commission_percent_snapshot: number | null
          company_id: string
          created_at: string
          documentation_check: boolean | null
          documentation_comment: string | null
          final_price: number
          general_comment: string | null
          id: string
          lead_id: string
          payment_check: boolean | null
          payment_comment: string | null
          quote_id: string | null
          rejection_reason: string | null
          resolved_at: string | null
          resolved_by: string | null
          scoring_check: boolean | null
          scoring_comment: string | null
          started_at: string
          status: Database["public"]["Enums"]["sale_status"]
          updated_at: string
          used_car_paid: number | null
          used_car_resold: number | null
          used_valuation_id: string | null
          vendor_id: string | null
        }
        Insert: {
          commission_percent_snapshot?: number | null
          company_id: string
          created_at?: string
          documentation_check?: boolean | null
          documentation_comment?: string | null
          final_price: number
          general_comment?: string | null
          id?: string
          lead_id: string
          payment_check?: boolean | null
          payment_comment?: string | null
          quote_id?: string | null
          rejection_reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          scoring_check?: boolean | null
          scoring_comment?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["sale_status"]
          updated_at?: string
          used_car_paid?: number | null
          used_car_resold?: number | null
          used_valuation_id?: string | null
          vendor_id?: string | null
        }
        Update: {
          commission_percent_snapshot?: number | null
          company_id?: string
          created_at?: string
          documentation_check?: boolean | null
          documentation_comment?: string | null
          final_price?: number
          general_comment?: string | null
          id?: string
          lead_id?: string
          payment_check?: boolean | null
          payment_comment?: string | null
          quote_id?: string | null
          rejection_reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          scoring_check?: boolean | null
          scoring_comment?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["sale_status"]
          updated_at?: string
          used_car_paid?: number | null
          used_car_resold?: number | null
          used_valuation_id?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_used_valuation_id_fkey"
            columns: ["used_valuation_id"]
            isOneToOne: false
            referencedRelation: "used_valuations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sheet_sources: {
        Row: {
          active: boolean
          assignment_rule_id: string | null
          branch_id: string | null
          campaign_id: string | null
          column_map: Json
          company_id: string
          created_at: string
          created_by: string | null
          gid: string
          id: string
          last_error: string | null
          last_result: string | null
          last_synced_at: string | null
          name: string
          poll_minutes: number
          product_type_id: string | null
          spreadsheet_id: string
          total_imported: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          column_map?: Json
          company_id: string
          created_at?: string
          created_by?: string | null
          gid?: string
          id?: string
          last_error?: string | null
          last_result?: string | null
          last_synced_at?: string | null
          name: string
          poll_minutes?: number
          product_type_id?: string | null
          spreadsheet_id: string
          total_imported?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          assignment_rule_id?: string | null
          branch_id?: string | null
          campaign_id?: string | null
          column_map?: Json
          company_id?: string
          created_at?: string
          created_by?: string | null
          gid?: string
          id?: string
          last_error?: string | null
          last_result?: string | null
          last_synced_at?: string | null
          name?: string
          poll_minutes?: number
          product_type_id?: string | null
          spreadsheet_id?: string
          total_imported?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sheet_sources_assignment_rule_id_fkey"
            columns: ["assignment_rule_id"]
            isOneToOne: false
            referencedRelation: "assignment_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_sources_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_sources_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_sources_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_sources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_sources_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
        ]
      }
      sheet_synced_rows: {
        Row: {
          imported_at: string
          lead_id: string | null
          row_hash: string
          source_id: string
        }
        Insert: {
          imported_at?: string
          lead_id?: string | null
          row_hash: string
          source_id: string
        }
        Update: {
          imported_at?: string
          lead_id?: string | null
          row_hash?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sheet_synced_rows_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sheet_synced_rows_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sheet_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_units: {
        Row: {
          branch_id: string
          brand: string
          buyer_doc: string | null
          buyer_name: string | null
          buyer_phone: string | null
          color: string | null
          commission_type: string | null
          commission_value: number | null
          company_id: string
          condition: string
          consignment_terms: string | null
          consignment_until: string | null
          consignor_name: string | null
          consignor_payout_override: number | null
          consignor_phone: string | null
          consignor_price: number | null
          created_at: string
          created_by: string | null
          currency: string
          delivered_at: string | null
          description: string | null
          edit_reason: string | null
          engine_number: string | null
          entry_date: string
          fuel: string | null
          id: string
          internal_code: string | null
          km: number | null
          lead_id: string | null
          list_price: number | null
          location: string | null
          model: string
          notes: string | null
          origin: string
          paperwork_currency: string
          paperwork_income: number | null
          payment_method: string | null
          plate: string | null
          purchase_price: number | null
          purchased_from: string | null
          responsible_id: string | null
          sale_collected_by: string
          sale_id: string | null
          sale_notes: string | null
          sale_price: number | null
          seller_id: string | null
          sold_at: string | null
          status: string
          status_changed_at: string
          status_changed_by: string | null
          updated_at: string
          used_valuation_id: string | null
          version: string | null
          vin: string | null
          written_off_reason: string | null
          year: number | null
        }
        Insert: {
          branch_id: string
          brand: string
          buyer_doc?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          color?: string | null
          commission_type?: string | null
          commission_value?: number | null
          company_id: string
          condition?: string
          consignment_terms?: string | null
          consignment_until?: string | null
          consignor_name?: string | null
          consignor_payout_override?: number | null
          consignor_phone?: string | null
          consignor_price?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          delivered_at?: string | null
          description?: string | null
          edit_reason?: string | null
          engine_number?: string | null
          entry_date?: string
          fuel?: string | null
          id?: string
          internal_code?: string | null
          km?: number | null
          lead_id?: string | null
          list_price?: number | null
          location?: string | null
          model: string
          notes?: string | null
          origin?: string
          paperwork_currency?: string
          paperwork_income?: number | null
          payment_method?: string | null
          plate?: string | null
          purchase_price?: number | null
          purchased_from?: string | null
          responsible_id?: string | null
          sale_collected_by?: string
          sale_id?: string | null
          sale_notes?: string | null
          sale_price?: number | null
          seller_id?: string | null
          sold_at?: string | null
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          updated_at?: string
          used_valuation_id?: string | null
          version?: string | null
          vin?: string | null
          written_off_reason?: string | null
          year?: number | null
        }
        Update: {
          branch_id?: string
          brand?: string
          buyer_doc?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          color?: string | null
          commission_type?: string | null
          commission_value?: number | null
          company_id?: string
          condition?: string
          consignment_terms?: string | null
          consignment_until?: string | null
          consignor_name?: string | null
          consignor_payout_override?: number | null
          consignor_phone?: string | null
          consignor_price?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          delivered_at?: string | null
          description?: string | null
          edit_reason?: string | null
          engine_number?: string | null
          entry_date?: string
          fuel?: string | null
          id?: string
          internal_code?: string | null
          km?: number | null
          lead_id?: string | null
          list_price?: number | null
          location?: string | null
          model?: string
          notes?: string | null
          origin?: string
          paperwork_currency?: string
          paperwork_income?: number | null
          payment_method?: string | null
          plate?: string | null
          purchase_price?: number | null
          purchased_from?: string | null
          responsible_id?: string | null
          sale_collected_by?: string
          sale_id?: string | null
          sale_notes?: string | null
          sale_price?: number | null
          seller_id?: string | null
          sold_at?: string | null
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          updated_at?: string
          used_valuation_id?: string | null
          version?: string | null
          vin?: string | null
          written_off_reason?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_units_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_units_used_valuation_id_fkey"
            columns: ["used_valuation_id"]
            isOneToOne: false
            referencedRelation: "used_valuations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          currency: string
          due_date: string
          id: string
          marked_paid_by: string | null
          paid_at: string | null
          period_month: number
          period_year: number
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
        }
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          currency?: string
          due_date: string
          id?: string
          marked_paid_by?: string | null
          paid_at?: string | null
          period_month: number
          period_year: number
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          currency?: string
          due_date?: string
          id?: string
          marked_paid_by?: string | null
          paid_at?: string | null
          period_month?: number
          period_year?: number
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_marked_paid_by_fkey"
            columns: ["marked_paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_defects: {
        Row: {
          area: string
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          expense_id: string | null
          id: string
          inspection_id: string | null
          priority: string
          repair_needed: boolean
          resolved_at: string | null
          responsible_id: string | null
          status: string
          supplier_id: string | null
          unit_id: string
          updated_at: string
        }
        Insert: {
          area?: string
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          description: string
          due_date?: string | null
          expense_id?: string | null
          id?: string
          inspection_id?: string | null
          priority?: string
          repair_needed?: boolean
          resolved_at?: string | null
          responsible_id?: string | null
          status?: string
          supplier_id?: string | null
          unit_id: string
          updated_at?: string
        }
        Update: {
          area?: string
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          expense_id?: string | null
          id?: string
          inspection_id?: string | null
          priority?: string
          repair_needed?: boolean
          resolved_at?: string | null
          responsible_id?: string | null
          status?: string
          supplier_id?: string | null
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_defects_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "fin_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "unit_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "fin_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_defects_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_inspection_items: {
        Row: {
          id: string
          inspection_id: string
          item_id: string | null
          label: string
          note: string | null
          sort: number
          state: string | null
        }
        Insert: {
          id?: string
          inspection_id: string
          item_id?: string | null
          label: string
          note?: string | null
          sort?: number
          state?: string | null
        }
        Update: {
          id?: string
          inspection_id?: string
          item_id?: string | null
          label?: string
          note?: string | null
          sort?: number
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unit_inspection_items_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "unit_inspections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_inspection_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "fin_checklist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_inspections: {
        Row: {
          branch_id: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          exterior: string | null
          fuel_level: string | null
          general_state: string | null
          id: string
          inspected_at: string
          inspector_id: string | null
          interior: string | null
          km: number | null
          mechanical: string | null
          notes: string | null
          status: string
          tires: string | null
          unit_id: string
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          exterior?: string | null
          fuel_level?: string | null
          general_state?: string | null
          id?: string
          inspected_at?: string
          inspector_id?: string | null
          interior?: string | null
          km?: number | null
          mechanical?: string | null
          notes?: string | null
          status?: string
          tires?: string | null
          unit_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          exterior?: string | null
          fuel_level?: string | null
          general_state?: string | null
          id?: string
          inspected_at?: string
          inspector_id?: string | null
          interior?: string | null
          km?: number | null
          mechanical?: string | null
          notes?: string | null
          status?: string
          tires?: string | null
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_inspections_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_inspections_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_inspections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_inspections_inspector_id_fkey"
            columns: ["inspector_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_inspections_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "stock_units"
            referencedColumns: ["id"]
          },
        ]
      }
      used_price_guide: {
        Row: {
          as_of: string
          brand: string
          brand_id: number
          created_at: string
          currency: string
          id: string
          model: string
          model_id: number | null
          source: string
          value: number
          vehicle_type: number
          version: string
          version_id: number | null
          year: number | null
        }
        Insert: {
          as_of: string
          brand: string
          brand_id: number
          created_at?: string
          currency: string
          id?: string
          model: string
          model_id?: number | null
          source?: string
          value: number
          vehicle_type?: number
          version: string
          version_id?: number | null
          year?: number | null
        }
        Update: {
          as_of?: string
          brand?: string
          brand_id?: number
          created_at?: string
          currency?: string
          id?: string
          model?: string
          model_id?: number | null
          source?: string
          value?: number
          vehicle_type?: number
          version?: string
          version_id?: number | null
          year?: number | null
        }
        Relationships: []
      }
      used_price_syncs: {
        Row: {
          as_of: string
          brands_failed: number
          brands_ok: number
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          rows_upserted: number
          source: string
        }
        Insert: {
          as_of: string
          brands_failed?: number
          brands_ok?: number
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          rows_upserted?: number
          source?: string
        }
        Update: {
          as_of?: string
          brands_failed?: number
          brands_ok?: number
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          rows_upserted?: number
          source?: string
        }
        Relationships: []
      }
      used_valuations: {
        Row: {
          brand: string
          breakdown: Json
          company_id: string
          condition: Database["public"]["Enums"]["vehicle_condition"]
          conversation_id: string | null
          created_at: string
          created_by: string | null
          guide_as_of: string
          guide_currency: string
          guide_source: string
          guide_value: number
          id: string
          km: number
          lead_id: string | null
          market_value: number
          model: string
          notes: string | null
          offer_max: number
          offer_min: number
          offer_sent: number | null
          sent_at: string | null
          version: string
          year: number
        }
        Insert: {
          brand: string
          breakdown?: Json
          company_id: string
          condition?: Database["public"]["Enums"]["vehicle_condition"]
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          guide_as_of: string
          guide_currency: string
          guide_source?: string
          guide_value: number
          id?: string
          km: number
          lead_id?: string | null
          market_value: number
          model: string
          notes?: string | null
          offer_max: number
          offer_min: number
          offer_sent?: number | null
          sent_at?: string | null
          version: string
          year: number
        }
        Update: {
          brand?: string
          breakdown?: Json
          company_id?: string
          condition?: Database["public"]["Enums"]["vehicle_condition"]
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          guide_as_of?: string
          guide_currency?: string
          guide_source?: string
          guide_value?: number
          id?: string
          km?: number
          lead_id?: string | null
          market_value?: number
          model?: string
          notes?: string | null
          offer_max?: number
          offer_min?: number
          offer_sent?: number | null
          sent_at?: string | null
          version?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "used_valuations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "used_valuations_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "used_valuations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "used_valuations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity_buckets: {
        Row: {
          bucket_start: string
          company_id: string
          first_seen_at: string
          last_seen_at: string
          pings: number
          section: string | null
          user_id: string
        }
        Insert: {
          bucket_start: string
          company_id: string
          first_seen_at?: string
          last_seen_at?: string
          pings?: number
          section?: string | null
          user_id: string
        }
        Update: {
          bucket_start?: string
          company_id?: string
          first_seen_at?: string
          last_seen_at?: string
          pings?: number
          section?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_activity_buckets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_activity_buckets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_product_types: {
        Row: {
          created_at: string
          product_type_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          product_type_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          product_type_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_product_types_product_type_id_fkey"
            columns: ["product_type_id"]
            isOneToOne: false
            referencedRelation: "product_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_product_types_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      valuation_settings: {
        Row: {
          company_id: string
          condition_adjust: Json
          created_at: string
          km_adjust_cap: number
          km_bonus_per_10k: number
          km_penalty_per_10k: number
          km_per_year: number
          margin_percent: number
          recon_percent: number
          spread_percent: number
          updated_at: string
          usd_rate: number | null
          usd_rate_updated_at: string | null
        }
        Insert: {
          company_id: string
          condition_adjust?: Json
          created_at?: string
          km_adjust_cap?: number
          km_bonus_per_10k?: number
          km_penalty_per_10k?: number
          km_per_year?: number
          margin_percent?: number
          recon_percent?: number
          spread_percent?: number
          updated_at?: string
          usd_rate?: number | null
          usd_rate_updated_at?: string | null
        }
        Update: {
          company_id?: string
          condition_adjust?: Json
          created_at?: string
          km_adjust_cap?: number
          km_bonus_per_10k?: number
          km_penalty_per_10k?: number
          km_per_year?: number
          margin_percent?: number
          recon_percent?: number
          spread_percent?: number
          updated_at?: string
          usd_rate?: number | null
          usd_rate_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "valuation_settings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      visits: {
        Row: {
          assigned_to: string | null
          branch_id: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          lead_id: string
          notes: string | null
          scheduled_at: string
          status: Database["public"]["Enums"]["visit_status"]
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          branch_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          scheduled_at: string
          status?: Database["public"]["Enums"]["visit_status"]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          branch_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          scheduled_at?: string
          status?: Database["public"]["Enums"]["visit_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visits_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          attempts: number
          event_id: string
          event_type: string
          last_error: string | null
          payload: Json
          processed_at: string | null
          provider: string
          received_at: string
          status: string
        }
        Insert: {
          attempts?: number
          event_id: string
          event_type: string
          last_error?: string | null
          payload: Json
          processed_at?: string | null
          provider?: string
          received_at?: string
          status?: string
        }
        Update: {
          attempts?: number
          event_id?: string
          event_type?: string
          last_error?: string | null
          payload?: Json
          processed_at?: string | null
          provider?: string
          received_at?: string
          status?: string
        }
        Relationships: []
      }
      whatsapp_templates: {
        Row: {
          body_preview: string | null
          category: string
          channel_id: string
          company_id: string
          created_at: string
          id: string
          is_standard: boolean
          language: string
          rejection_reason: string | null
          source_message_template_id: string | null
          status: string
          updated_at: string
          variables: Json
          zernio_template_name: string
        }
        Insert: {
          body_preview?: string | null
          category: string
          channel_id: string
          company_id: string
          created_at?: string
          id?: string
          is_standard?: boolean
          language: string
          rejection_reason?: string | null
          source_message_template_id?: string | null
          status?: string
          updated_at?: string
          variables?: Json
          zernio_template_name: string
        }
        Update: {
          body_preview?: string | null
          category?: string
          channel_id?: string
          company_id?: string
          created_at?: string
          id?: string
          is_standard?: boolean
          language?: string
          rejection_reason?: string | null
          source_message_template_id?: string | null
          status?: string
          updated_at?: string
          variables?: Json
          zernio_template_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_templates_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "messaging_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_templates_source_message_template_id_fkey"
            columns: ["source_message_template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acting_manager_id: { Args: never; Returns: string }
      active_lead_counts: {
        Args: { p_user_ids: string[] }
        Returns: {
          cnt: number
          user_id: string
        }[]
      }
      activity_by_day: {
        Args: {
          p_from: string
          p_to: string
          p_tz?: string
          p_user_ids?: string[]
        }
        Returns: {
          day: string
          minutes: number
        }[]
      }
      activity_by_section: {
        Args: { p_from: string; p_to: string; p_user_ids?: string[] }
        Returns: {
          minutes: number
          section: string
        }[]
      }
      activity_user_days: {
        Args: { p_from: string; p_to: string; p_tz?: string; p_user_id: string }
        Returns: {
          day: string
          first_at: string
          last_at: string
          minutes: number
        }[]
      }
      activity_user_hours: {
        Args: { p_from: string; p_to: string; p_tz?: string; p_user_id: string }
        Returns: {
          hour_of_day: number
          minutes: number
        }[]
      }
      activity_user_totals: {
        Args: {
          p_from: string
          p_to: string
          p_tz?: string
          p_user_ids?: string[]
        }
        Returns: {
          active_days: number
          last_at: string
          minutes: number
          start_avg_minutes: number
          user_id: string
        }[]
      }
      assign_conversation_by_rule: {
        Args: { p_conversation_id: string; p_rule_id?: string }
        Returns: string
      }
      assign_conversation_to_active_vendor: {
        Args: { p_conversation_id: string }
        Returns: string
      }
      assign_lead: {
        Args: { p_lead_id: string; p_rule_id?: string }
        Returns: string
      }
      assign_lead_from_form: {
        Args: { p_lead_id: string; p_meta_form_id: string }
        Returns: string
      }
      assign_leads_bulk: {
        Args: { p_lead_ids: string[]; p_rule_id?: string }
        Returns: number
      }
      assignment_wheel: {
        Args: { p_rule_id: string }
        Returns: {
          slot: number
          user_id: string
        }[]
      }
      auto_assign_lead: { Args: { p_lead_id: string }; Returns: string }
      bulk_assign_leads: { Args: { p_lead_ids: string[] }; Returns: number }
      bump_assistant_cache_hit: { Args: { p_id: string }; Returns: undefined }
      bump_assistant_gap_hit: { Args: { p_id: string }; Returns: undefined }
      company_in_my_group: { Args: { cid: string }; Returns: boolean }
      current_company_id: { Args: never; Returns: string }
      current_group_id: { Args: never; Returns: string }
      current_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      current_user_product_type_ids: { Args: never; Returns: string[] }
      duplicate_lead_groups: {
        Args: never
        Returns: {
          lead_count: number
          lead_ids: string[]
          phone_e164: string
        }[]
      }
      effective_assignment_rule: {
        Args: { p_company_id: string; p_rule_id: string }
        Returns: string
      }
      fin_account_ids: { Args: never; Returns: string[] }
      fin_accounts_ensure: { Args: never; Returns: undefined }
      fin_branch_ids: { Args: never; Returns: string[] }
      fin_checklist_ensure: { Args: never; Returns: undefined }
      fin_create_loan: { Args: { p: Json }; Returns: string }
      fin_recalc_due: { Args: { p_id: string }; Returns: undefined }
      fin_recalc_expense: { Args: { p_id: string }; Returns: undefined }
      fin_register_deposit: {
        Args: { p: Json; p_unit_id: string }
        Returns: undefined
      }
      fin_register_sale: {
        Args: { p: Json; p_unit_id: string }
        Returns: undefined
      }
      fin_reverse_movement: {
        Args: { p_date?: string; p_id: string; p_reason: string }
        Returns: undefined
      }
      fin_sync_unit_dues: { Args: { p_unit_id: string }; Returns: undefined }
      fin_transfer: { Args: { p: Json }; Returns: string }
      fin_unregister_sale: {
        Args: { p_reason: string; p_unit_id: string }
        Returns: undefined
      }
      fin_upsert_auto_due: {
        Args: {
          p_amount: number
          p_counterparty: string
          p_currency: string
          p_description: string
          p_direction: string
          p_due_date: string
          p_source: string
          p_unit: Database["public"]["Tables"]["stock_units"]["Row"]
        }
        Returns: undefined
      }
      guide_brands: { Args: never; Returns: string[] }
      guide_latest_as_of: { Args: never; Returns: string }
      guide_models: { Args: { p_brand: string }; Returns: string[] }
      guide_versions: {
        Args: { p_brand: string; p_model: string }
        Returns: string[]
      }
      guide_years: {
        Args: { p_brand: string; p_model: string; p_version: string }
        Returns: number[]
      }
      has_overdue_payment: {
        Args: { p_company_id: string; p_grace_days?: number }
        Returns: boolean
      }
      increment_form_submissions: {
        Args: { p_form_id: string }
        Returns: undefined
      }
      is_super_admin: { Args: never; Returns: boolean }
      kb_plan_covers: {
        Args: {
          p_min_plan: Database["public"]["Enums"]["company_plan"]
          p_plan: Database["public"]["Enums"]["company_plan"]
        }
        Returns: boolean
      }
      lead_scheduled_horizon: { Args: { p_lead_id: string }; Returns: string }
      lead_status_counts: {
        Args: never
        Returns: {
          cnt: number
          status: Database["public"]["Enums"]["lead_status"]
        }[]
      }
      match_assistant_cache: {
        Args: {
          min_similarity?: number
          p_scope_key: string
          query_embedding: string
        }
        Returns: {
          answer: string
          id: string
          similarity: number
          sources: Json
        }[]
      }
      match_assistant_gaps: {
        Args: { min_similarity?: number; query_embedding: string }
        Returns: {
          cluster_id: string
          id: string
          question: string
          similarity: number
        }[]
      }
      match_kb: {
        Args: {
          candidate_count?: number
          match_count?: number
          p_features?: string[]
          p_plan?: Database["public"]["Enums"]["company_plan"]
          p_role: Database["public"]["Enums"]["user_role"]
          p_route?: string
          per_article?: number
          query_embedding: string
          query_text: string
        }
        Returns: {
          article_id: string
          chunk_id: string
          content: string
          heading_path: string
          score: number
          similarity: number
          slug: string
          summary: string
          text_rank: number
          title: string
          vector_rank: number
        }[]
      }
      merge_leads: {
        Args: { p_absorbed: string[]; p_reason?: string; p_survivor: string }
        Returns: Json
      }
      my_group_company_ids: { Args: never; Returns: string[] }
      pick_campaign_branch: { Args: { p_campaign_id: string }; Returns: string }
      rls_audit: {
        Args: never
        Returns: {
          command: string
          policy_name: string
          rls_enabled: boolean
          roles: string[]
          table_name: string
        }[]
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      stock_units_brief: {
        Args: { ids?: string[]; q?: string }
        Returns: {
          branch_id: string
          brand: string
          color: string
          condition: string
          currency: string
          id: string
          internal_code: string
          km: number
          list_price: number
          model: string
          plate: string
          status: string
          version: string
          year: number
        }[]
      }
      track_user_activity: { Args: { p_section?: string }; Returns: undefined }
    }
    Enums: {
      assistant_gap_status: "abierto" | "respondido" | "descartado"
      assistant_report_status:
        | "abierto"
        | "en_curso"
        | "resuelto"
        | "descartado"
      bot_mode: "draft" | "auto"
      branch_request_status: "pending" | "approved" | "rejected" | "canceled"
      branch_status: "active" | "inactive"
      campaign_origin:
        | "meta_ads"
        | "google_ads"
        | "whatsapp"
        | "showroom"
        | "referral"
        | "web"
        | "email"
        | "instagram"
        | "tiktok_ads"
        | "marketplace"
        | "portal_usados"
        | "inbound_call"
        | "other"
      campaign_status: "active" | "inactive"
      channel_platform:
        | "whatsapp"
        | "instagram"
        | "facebook"
        | "metaads"
        | "tiktok"
        | "google"
      channel_status: "connecting" | "active" | "disconnected" | "error"
      commercial_lead_status:
        | "new"
        | "contacted"
        | "demo_scheduled"
        | "demo_done"
        | "won"
        | "lost"
      company_plan:
        | "inicial"
        | "estandar"
        | "personalizado"
        | "free"
        | "starter"
        | "professional"
        | "enterprise"
        | "corporate"
      company_status: "pending" | "active" | "suspended"
      conversation_status: "open" | "snoozed" | "closed"
      interest_kind:
        | "cuadro"
        | "cumpleanos"
        | "familia"
        | "hobby"
        | "mascota"
        | "profesion"
        | "vehiculo_actual"
        | "no_molestar"
        | "otro"
      kb_source: "repo" | "generado" | "manual"
      lead_assignment_mode: "auto" | "round_robin" | "fixed" | "pool"
      lead_assignment_strategy: "balanced" | "turns" | "pool"
      lead_payment_method:
        | "cash"
        | "financed"
        | "savings_plan"
        | "used_car"
        | "other"
      lead_status:
        | "new"
        | "contacted"
        | "interested"
        | "quoted"
        | "not_interested"
        | "evaluating"
        | "accepted"
        | "rejected"
        | "closed"
      lead_temperature: "hot" | "warm" | "cold"
      message_delivery: "queued" | "sent" | "delivered" | "read" | "failed"
      message_direction: "inbound" | "outbound"
      note_activity:
        | "email_sent"
        | "phone_call"
        | "whatsapp"
        | "meeting_held"
        | "quote_sent"
        | "other"
      payment_status: "pending" | "paid" | "overdue"
      product_type_status: "active" | "inactive"
      profile_status: "pending" | "active" | "inactive" | "deleted"
      quote_modality: "cash" | "financed" | "savings_plan"
      sale_status: "evaluating" | "accepted" | "rejected"
      task_priority: "low" | "medium" | "high"
      task_type:
        | "call"
        | "meeting"
        | "quote_send"
        | "follow_up"
        | "document"
        | "other"
      user_role:
        | "super_admin"
        | "admin"
        | "manager"
        | "sales"
        | "data_provider"
        | "supervisor"
        | "group_admin"
      vehicle_condition: "excelente" | "bueno" | "regular" | "malo"
      visit_status: "scheduled" | "completed" | "no_show" | "canceled"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      assistant_gap_status: ["abierto", "respondido", "descartado"],
      assistant_report_status: [
        "abierto",
        "en_curso",
        "resuelto",
        "descartado",
      ],
      bot_mode: ["draft", "auto"],
      branch_request_status: ["pending", "approved", "rejected", "canceled"],
      branch_status: ["active", "inactive"],
      campaign_origin: [
        "meta_ads",
        "google_ads",
        "whatsapp",
        "showroom",
        "referral",
        "web",
        "email",
        "instagram",
        "tiktok_ads",
        "marketplace",
        "portal_usados",
        "inbound_call",
        "other",
      ],
      campaign_status: ["active", "inactive"],
      channel_platform: [
        "whatsapp",
        "instagram",
        "facebook",
        "metaads",
        "tiktok",
        "google",
      ],
      channel_status: ["connecting", "active", "disconnected", "error"],
      commercial_lead_status: [
        "new",
        "contacted",
        "demo_scheduled",
        "demo_done",
        "won",
        "lost",
      ],
      company_plan: [
        "inicial",
        "estandar",
        "personalizado",
        "free",
        "starter",
        "professional",
        "enterprise",
        "corporate",
      ],
      company_status: ["pending", "active", "suspended"],
      conversation_status: ["open", "snoozed", "closed"],
      interest_kind: [
        "cuadro",
        "cumpleanos",
        "familia",
        "hobby",
        "mascota",
        "profesion",
        "vehiculo_actual",
        "no_molestar",
        "otro",
      ],
      kb_source: ["repo", "generado", "manual"],
      lead_assignment_mode: ["auto", "round_robin", "fixed", "pool"],
      lead_assignment_strategy: ["balanced", "turns", "pool"],
      lead_payment_method: [
        "cash",
        "financed",
        "savings_plan",
        "used_car",
        "other",
      ],
      lead_status: [
        "new",
        "contacted",
        "interested",
        "quoted",
        "not_interested",
        "evaluating",
        "accepted",
        "rejected",
        "closed",
      ],
      lead_temperature: ["hot", "warm", "cold"],
      message_delivery: ["queued", "sent", "delivered", "read", "failed"],
      message_direction: ["inbound", "outbound"],
      note_activity: [
        "email_sent",
        "phone_call",
        "whatsapp",
        "meeting_held",
        "quote_sent",
        "other",
      ],
      payment_status: ["pending", "paid", "overdue"],
      product_type_status: ["active", "inactive"],
      profile_status: ["pending", "active", "inactive", "deleted"],
      quote_modality: ["cash", "financed", "savings_plan"],
      sale_status: ["evaluating", "accepted", "rejected"],
      task_priority: ["low", "medium", "high"],
      task_type: [
        "call",
        "meeting",
        "quote_send",
        "follow_up",
        "document",
        "other",
      ],
      user_role: [
        "super_admin",
        "admin",
        "manager",
        "sales",
        "data_provider",
        "supervisor",
        "group_admin",
      ],
      vehicle_condition: ["excelente", "bueno", "regular", "malo"],
      visit_status: ["scheduled", "completed", "no_show", "canceled"],
    },
  },
} as const
