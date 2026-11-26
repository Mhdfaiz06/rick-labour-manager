// Generated from the live Supabase project. Regenerate after a migration:
//   npx supabase gen types typescript --project-id evayanxepugzleatrqqf --schema public > src/lib/database.types.ts
// then re-add the short aliases at the bottom.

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      report_messages: {
        Row: {
          id: number
          report_id: string
          author: string | null
          body: string
          created_at: string
        }
        Insert: {
          id?: number
          report_id: string
          author?: string | null
          body: string
          created_at?: string
        }
        Update: {
          id?: number
          report_id?: string
          author?: string | null
          body?: string
          created_at?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          id: string
          report_no: number
          user_id: string
          user_name: string
          user_role: string
          category: string
          description: string
          app_version: string
          page: string
          entry_id: string | null
          device: string
          screenshot_path: string | null
          status: string
          dev_read_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          report_no?: number
          user_id: string
          user_name: string
          user_role: string
          category: string
          description: string
          app_version?: string
          page?: string
          entry_id?: string | null
          device?: string
          screenshot_path?: string | null
          status?: string
          dev_read_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          report_no?: number
          user_id?: string
          user_name?: string
          user_role?: string
          category?: string
          description?: string
          app_version?: string
          page?: string
          entry_id?: string | null
          device?: string
          screenshot_path?: string | null
          status?: string
          dev_read_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      attendance_released: {
        Row: {
          reason: string | null
          released_at: string
          released_by: string | null
          road_code: string
          statement_id: string
          work_date: string
        }
        Insert: {
          reason?: string | null
          released_at?: string
          released_by?: string | null
          road_code: string
          statement_id: string
          work_date: string
        }
        Update: {
          reason?: string | null
          released_at?: string
          released_by?: string | null
          road_code?: string
          statement_id?: string
          work_date?: string
        }
        Relationships: []
      }
      attendance_rows: {
        Row: {
          extras: Json
          labourer_id: string
          labourer_name: string
          present: boolean
          sheet_id: number
          work: Json
        }
        Insert: {
          extras?: Json
          labourer_id: string
          labourer_name: string
          present: boolean
          sheet_id: number
          work?: Json
        }
        Update: {
          extras?: Json
          labourer_id?: string
          labourer_name?: string
          present?: boolean
          sheet_id?: number
          work?: Json
        }
        Relationships: []
      }
      attendance_sheets: {
        Row: {
          contributors: string[]
          edited_at: string | null
          edited_by: string | null
          edited_by_name: string | null
          id: number
          marked_at: string
          marked_by: string | null
          marked_by_name: string
          road_code: string
          version: number
          work_date: string
        }
        Insert: {
          contributors?: string[]
          edited_at?: string | null
          edited_by?: string | null
          edited_by_name?: string | null
          id?: number
          marked_at?: string
          marked_by?: string | null
          marked_by_name: string
          road_code: string
          version?: number
          work_date: string
        }
        Update: {
          contributors?: string[]
          edited_at?: string | null
          edited_by?: string | null
          edited_by_name?: string | null
          id?: number
          marked_at?: string
          marked_by?: string | null
          marked_by_name?: string
          road_code?: string
          version?: number
          work_date?: string
        }
        Relationships: []
      }
      keepalive: {
        Row: {
          id: boolean
          last_ping_at: string | null
        }
        Insert: {
          id?: boolean
          last_ping_at?: string | null
        }
        Update: {
          id?: boolean
          last_ping_at?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: number
          last_used_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: number
          last_used_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: number
          last_used_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          report_id: string | null
          actor: string | null
          body: string
          created_at: string
          entry_id: string | null
          id: number
          pushed_at: string | null
          read_at: string | null
          recipient: string
          title: string
          type: string
        }
        Insert: {
          report_id?: string | null
          actor?: string | null
          body?: string
          created_at?: string
          entry_id?: string | null
          id?: number
          pushed_at?: string | null
          read_at?: string | null
          recipient: string
          title: string
          type: string
        }
        Update: {
          report_id?: string | null
          actor?: string | null
          body?: string
          created_at?: string
          entry_id?: string | null
          id?: number
          pushed_at?: string | null
          read_at?: string | null
          recipient?: string
          title?: string
          type?: string
        }
        Relationships: []
      }
      week_end_changes: {
        Row: {
          changed_at: string
          changed_by: string | null
          effective_from: string
          id: number
          week_end_day: number
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          effective_from: string
          id?: number
          week_end_day: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          effective_from?: string
          id?: number
          week_end_day?: number
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          push_function_url: string | null
          id: boolean
          updated_at: string | null
          updated_by: string | null
          week_end_day: number
        }
        Insert: {
          push_function_url?: string | null
          id?: boolean
          updated_at?: string | null
          updated_by?: string | null
          week_end_day?: number
        }
        Update: {
          push_function_url?: string | null
          id?: boolean
          updated_at?: string | null
          updated_by?: string | null
          week_end_day?: number
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          at: string
          details: Json | null
          entity: string | null
          entity_id: string | null
          id: number
        }
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          at?: string
          details?: Json | null
          entity?: string | null
          entity_id?: string | null
          id?: never
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          at?: string
          details?: Json | null
          entity?: string | null
          entity_id?: string | null
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_fkey"
            columns: ["actor"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      developer_credentials: {
        Row: {
          failed_count: number
          locked_until: string | null
          pin_hash: string
          updated_at: string
          user_id: string
        }
        Insert: {
          failed_count?: number
          locked_until?: string | null
          pin_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          failed_count?: number
          locked_until?: string | null
          pin_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "developer_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      labourers: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          full_name: string
          id: string
          phone: string | null
          road_code: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          full_name: string
          id?: string
          phone?: string | null
          road_code: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          road_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labourers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labourers_road_code_fkey"
            columns: ["road_code"]
            isOneToOne: false
            referencedRelation: "roads"
            referencedColumns: ["code"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string
          id: string
          must_change_pin: boolean
          phone: string
          road_access: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          full_name: string
          id: string
          must_change_pin?: boolean
          phone: string
          road_access?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string
          id?: string
          must_change_pin?: boolean
          phone?: string
          road_access?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      roads: {
        Row: {
          code: string
          length_km: number | null
          name: string
        }
        Insert: {
          code: string
          length_km?: number | null
          name: string
        }
        Update: {
          code?: string
          length_km?: number | null
          name?: string
        }
        Relationships: []
      }
      statement_edits: {
        Row: {
          at: string
          changes: Json
          edited_by: string | null
          editor_name: string
          id: number
          statement_id: string
        }
        Insert: {
          at?: string
          changes: Json
          edited_by?: string | null
          editor_name: string
          id?: never
          statement_id: string
        }
        Update: {
          at?: string
          changes?: Json
          edited_by?: string | null
          editor_name?: string
          id?: never
          statement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "statement_edits_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statement_edits_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["id"]
          },
        ]
      }
      statement_lines: {
        Row: {
          added_day: string | null
          sun: boolean
          allowance: number
          basic: number
          breakdown: Json
          days: number | null
          deduction: number
          extra: number
          extras: Json
          fri: boolean
          grass_days: number
          gross: number
          id: string
          labourer_id: string
          labourer_name: string
          mon: boolean
          net: number
          plan_id: number | null
          plan_overridden: boolean
          plan_snapshot: Json | null
          position: number
          reject_reason: string | null
          rejected: boolean
          sat: boolean
          statement_id: string
          thu: boolean
          tue: boolean
          wed: boolean
          work: Json
        }
        Insert: {
          added_day?: string | null
          sun?: boolean
          allowance?: number
          basic?: number
          breakdown?: Json
          days?: number | null
          deduction?: number
          extra?: number
          extras?: Json
          fri?: boolean
          grass_days?: number
          gross?: number
          id?: string
          labourer_id: string
          labourer_name: string
          mon?: boolean
          net?: number
          plan_id?: number | null
          plan_overridden?: boolean
          plan_snapshot?: Json | null
          position: number
          reject_reason?: string | null
          rejected?: boolean
          sat?: boolean
          statement_id: string
          thu?: boolean
          tue?: boolean
          wed?: boolean
          work?: Json
        }
        Update: {
          added_day?: string | null
          sun?: boolean
          allowance?: number
          basic?: number
          breakdown?: Json
          days?: number | null
          deduction?: number
          extra?: number
          extras?: Json
          fri?: boolean
          grass_days?: number
          gross?: number
          id?: string
          labourer_id?: string
          labourer_name?: string
          mon?: boolean
          net?: number
          plan_id?: number | null
          plan_overridden?: boolean
          plan_snapshot?: Json | null
          position?: number
          reject_reason?: string | null
          rejected?: boolean
          sat?: boolean
          statement_id?: string
          thu?: boolean
          tue?: boolean
          wed?: boolean
          work?: Json
        }
        Relationships: [
          {
            foreignKeyName: "statement_lines_labourer_id_fkey"
            columns: ["labourer_id"]
            isOneToOne: false
            referencedRelation: "labourers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statement_lines_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "wage_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statement_lines_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["id"]
          },
        ]
      }
      statements: {
        Row: {
          source: string
          entry_type: string
          period_end: string
          period_start: string
          basic_rate: number
          created_at: string
          edit_count: number
          entry_no: number
          grass_rate: number
          id: string
          labourer_count: number
          plan_id: number | null
          plan_snapshot: Json | null
          resubmission_of: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_name: string | null
          road_code: string
          section: string
          status: Database["public"]["Enums"]["stmt_status"]
          submitted_by: string
          supervisor_name: string
          total_allowance: number
          total_basic: number
          total_days: number
          total_deduction: number
          total_extra: number
          total_grass_days: number
          total_net: number
          updated_at: string | null
          version: number
          week_ending: string
        }
        Insert: {
          source?: string
          entry_type?: string
          period_end?: string
          period_start?: string
          basic_rate: number
          created_at?: string
          edit_count?: number
          entry_no?: number
          grass_rate: number
          id?: string
          labourer_count?: number
          plan_id?: number | null
          plan_snapshot?: Json | null
          resubmission_of?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_name?: string | null
          road_code: string
          section: string
          status?: Database["public"]["Enums"]["stmt_status"]
          submitted_by: string
          supervisor_name: string
          total_allowance?: number
          total_basic?: number
          total_days?: number
          total_deduction?: number
          total_extra?: number
          total_grass_days?: number
          total_net?: number
          updated_at?: string | null
          version?: number
          week_ending: string
        }
        Update: {
          source?: string
          entry_type?: string
          period_end?: string
          period_start?: string
          basic_rate?: number
          created_at?: string
          edit_count?: number
          entry_no?: number
          grass_rate?: number
          id?: string
          labourer_count?: number
          plan_id?: number | null
          plan_snapshot?: Json | null
          resubmission_of?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_name?: string | null
          road_code?: string
          section?: string
          status?: Database["public"]["Enums"]["stmt_status"]
          submitted_by?: string
          supervisor_name?: string
          total_allowance?: number
          total_basic?: number
          total_days?: number
          total_deduction?: number
          total_extra?: number
          total_grass_days?: number
          total_net?: number
          updated_at?: string | null
          version?: number
          week_ending?: string
        }
        Relationships: [
          {
            foreignKeyName: "statements_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "wage_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statements_resubmission_of_fkey"
            columns: ["resubmission_of"]
            isOneToOne: false
            referencedRelation: "statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statements_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statements_road_code_fkey"
            columns: ["road_code"]
            isOneToOne: false
            referencedRelation: "roads"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "statements_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wage_plan_components: {
        Row: {
          code: string
          id: number
          kind: string
          name: string
          plan_id: number
          position: number
          rate: number
        }
        Insert: {
          code: string
          id?: never
          kind: string
          name: string
          plan_id: number
          position?: number
          rate: number
        }
        Update: {
          code?: string
          id?: never
          kind?: string
          name?: string
          plan_id?: number
          position?: number
          rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "wage_plan_components_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "wage_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      wage_plans: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description: string | null
          id: number
          is_default: boolean
          name: string | null
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: never
          is_default?: boolean
          name?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: never
          is_default?: boolean
          name?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wage_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wage_plans_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wage_rates: {
        Row: {
          basic_rate: number
          created_at: string
          created_by: string | null
          effective_from: string
          grass_rate: number
          id: number
        }
        Insert: {
          basic_rate: number
          created_at?: string
          created_by?: string | null
          effective_from: string
          grass_rate: number
          id?: never
        }
        Update: {
          basic_rate?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          grass_rate?: number
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "wage_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      labourer_last_seen: {
        Row: {
          labourer_id: string | null
          last_week: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statement_lines_labourer_id_fkey"
            columns: ["labourer_id"]
            isOneToOne: false
            referencedRelation: "labourers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      report_category_label: { Args: { p: string }; Returns: string }
      is_developer: { Args: never; Returns: boolean }
      attach_report_screenshot: { Args: { p_report: string }; Returns: string }
      send_report: { Args: { p_category: string; p_description: string; p_app_version?: string; p_page?: string; p_device?: string; p_entry?: string }; Returns: Json }
      attendance_bill_preview: { Args: { p_road: string; p_week_end: string; p_entry?: string }; Returns: Json }
      create_attendance_bill: { Args: { p: Json }; Returns: string }
      save_attendance: { Args: { p_road: string; p_date: string; p_rows: Json; p_version?: number }; Returns: Json }
      attendance_week: { Args: { p_road: string; p_week_end?: string }; Returns: Json }
      attendance_home: { Args: never; Returns: Json }
      get_attendance: { Args: { p_road: string; p_date?: string }; Returns: Json }
      keepalive_ping: { Args: never; Returns: string }
      delete_push_subscription: { Args: { p_endpoint: string }; Returns: undefined }
      save_push_subscription: { Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_user_agent?: string }; Returns: undefined }
      mark_notifications_read: { Args: { p_ids?: number[] }; Returns: number }
      set_week_end_day: { Args: { p_day: number }; Returns: Json }
      entry_periods: { Args: { p_count?: number }; Returns: Json }
      add_road: {
        Args: { p_code: string; p_length_km?: number; p_name: string }
        Returns: undefined
      }
      add_wage_rate: {
        Args: { p_basic: number; p_effective_from: string; p_grass: number }
        Returns: undefined
      }
      can_access_road: { Args: { code: string }; Returns: boolean }
      check_entry: { Args: { p: Json; p_edit?: string; p_version?: number }; Returns: Json }
      check_resubmission: {
        Args: { p_me: string; p_original: string }
        Returns: undefined
      }
      clear_must_change_pin: { Args: never; Returns: undefined }
      create_wage_plan: { Args: { p: Json }; Returns: number }
      current_profile: {
        Args: never
        Returns: {
          active: boolean
          created_at: string
          full_name: string
          id: string
          must_change_pin: boolean
          phone: string
          road_access: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dashboard_summary: { Args: never; Returns: Json }
      default_plan_id: { Args: never; Returns: number }
      delete_road: { Args: { p_code: string }; Returns: undefined }
      delete_wage_plan: { Args: { p_id: number }; Returns: undefined }
      dev_audit: {
        Args: {
          p_action: string
          p_actor: string
          p_details: Json
          p_entity: string
          p_entity_id: string
        }
        Returns: undefined
      }
      dev_check_columns: {
        Args: { p_table: string; p_values: Json }
        Returns: string[]
      }
      dev_check_table: { Args: { p_table: string }; Returns: undefined }
      dev_create_developer: {
        Args: { p_full_name: string; p_id: string }
        Returns: undefined
      }
      dev_delete: {
        Args: { p_actor: string; p_pk: string; p_table: string }
        Returns: undefined
      }
      dev_delete_entries_filtered: {
        Args: {
          p_actor: string
          p_expected: number
          p_filter: Json
          p_include_approved?: boolean
        }
        Returns: Json
      }
      dev_delete_entry: {
        Args: { p_actor: string; p_id: string }
        Returns: Json
      }
      dev_delete_entry_set: {
        Args: { p_actor: string; p_ids: string[]; p_via: string }
        Returns: number
      }
      dev_dependents: { Args: { p_pk: string; p_table: string }; Returns: Json }
      dev_entries: {
        Args: { p_filter: Json; p_limit?: number; p_offset?: number }
        Returns: Json
      }
      dev_entries_filtered_impact: { Args: { p_filter: Json }; Returns: Json }
      dev_entries_impact: { Args: { p_ids: string[] }; Returns: Json }
      dev_entry_detail: { Args: { p_id: string }; Returns: Json }
      dev_entry_ids: { Args: { p_filter: Json }; Returns: string[] }
      dev_filter_applied: { Args: { p_filter: Json }; Returns: boolean }
      dev_fk_options: { Args: { p_table: string }; Returns: Json }
      dev_insert: {
        Args: { p_actor: string; p_table: string; p_values: Json }
        Returns: Json
      }
      dev_login_record: {
        Args: { p_ok: boolean; p_what?: string }
        Returns: Json
      }
      dev_login_state: { Args: never; Returns: Json }
      dev_order: { Args: { p_table: string }; Returns: string }
      dev_pk: { Args: { p_table: string }; Returns: string }
      dev_readonly_column: {
        Args: { p_column: string; p_table: string }
        Returns: boolean
      }
      dev_readonly_table: { Args: { p_table: string }; Returns: string }
      dev_rows: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_table: string
        }
        Returns: Json
      }
      dev_schema: { Args: never; Returns: Json }
      dev_set_developer_name: {
        Args: { p_full_name: string }
        Returns: undefined
      }
      dev_set_pin_hash: {
        Args: { p_hash: string; p_via?: string }
        Returns: undefined
      }
      dev_stats: { Args: never; Returns: Json }
      dev_tables: { Args: never; Returns: string[] }
      dev_update: {
        Args: { p_actor: string; p_pk: string; p_table: string; p_values: Json }
        Returns: Json
      }
      developer_id: { Args: never; Returns: string }
      entry_diff: { Args: { a: Json; b: Json }; Returns: Json }
      entry_family: { Args: { p_ids: string[] }; Returns: string[] }
      entry_json: { Args: { p_id: string }; Returns: Json }
      entry_plan: { Args: { p: Json }; Returns: number }
      in_revision_chain: {
        Args: { p_ancestor: string; p_start: string }
        Returns: boolean
      }
      is_active_user: { Args: never; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      line_compute: {
        Args: {
          p_days: number
          p_deduction: number
          p_extras: Json
          p_name: string
          p_snapshot: Json
          p_work: Json
        }
        Returns: Json
      }
      line_words: { Args: { l: Json }; Returns: Json }
      list_wage_plans: { Args: never; Returns: Json }
      log_sign_in: { Args: never; Returns: undefined }
      plan_audit_view: { Args: { p_plan: number }; Returns: Json }
      plan_auto_name: { Args: { p_plan: number }; Returns: string }
      plan_for_rates: { Args: { p_bw: number; p_gc: number }; Returns: number }
      plan_put_components: {
        Args: { p_components: Json; p_plan: number }
        Returns: undefined
      }
      plan_snapshot: { Args: { p_plan: number }; Returns: Json }
      put_statement_lines: {
        Args: {
          p_entry_plan: number
          p_id: string
          p_lines: Json
          p_road: string
        }
        Returns: undefined
      }
      rate_for: {
        Args: { d: string }
        Returns: {
          basic_rate: number
          created_at: string
          created_by: string | null
          effective_from: string
          grass_rate: number
          id: number
        }
        SetofOptions: {
          from: "*"
          to: "wage_rates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_statement: {
        Args: {
          p_decision: Database["public"]["Enums"]["stmt_status"]
          p_id: string
          p_note?: string
          p_rejected?: Json
          p_version?: number
        }
        Returns: undefined
      }
      submit_statement: { Args: { p: Json }; Returns: string }
      today_ist: { Args: never; Returns: string }
      upcoming_saturday: { Args: { d?: string }; Returns: string }
      update_road: {
        Args: { p_code: string; p_length_km?: number; p_name: string }
        Returns: undefined
      }
      update_statement: {
        Args: { p: Json; p_id: string; p_version: number }
        Returns: number
      }
      update_wage_plan: { Args: { p: Json; p_id: number }; Returns: undefined }
      write_audit: {
        Args: {
          p_action: string
          p_details: Json
          p_entity: string
          p_entity_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      stmt_status:
        | "pending"
        | "approved"
        | "rejected"
        | "labour_rejected"
        | "superseded"
      user_role: "admin" | "supervisor" | "developer"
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
      stmt_status: [
        "pending",
        "approved",
        "rejected",
        "labour_rejected",
        "superseded",
      ],
      user_role: ["admin", "supervisor", "developer"],
    },
  },
} as const

// ---- short aliases used across the app (keep when regenerating) ----
type PublicTables = Database['public']['Tables']
type PublicEnums = Database['public']['Enums']
export type Row<T extends keyof PublicTables> = PublicTables[T]['Row']
export type Profile = Row<'profiles'>
export type Road = Row<'roads'>
export type WageRate = Row<'wage_rates'>
export type WagePlanRow = Row<'wage_plans'>
export type Labourer = Row<'labourers'>
export type Statement = Row<'statements'>
export type StatementLine = Row<'statement_lines'>
export type AuditEntry = Row<'audit_log'>
export type StatementEdit = Row<'statement_edits'>
export type Role = PublicEnums['user_role']
export type RoadAccessValue = string
export type Status = PublicEnums['stmt_status']
