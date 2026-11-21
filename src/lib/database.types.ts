// Database types for supabase-js.
// Hand-written to match supabase/migrations until the cloud project exists.
// Once linked, regenerate with:
//   npx supabase gen types typescript --linked > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type UserRole = 'admin' | 'supervisor'
type RoadAccess = 'ALL' | 'KK' | 'VC'
type StmtStatus = 'pending' | 'approved' | 'rejected'

export type Database = {
  public: {
    Tables: {
      roads: {
        Row: { code: string; name: string; length_km: number | null }
        Insert: { code: string; name: string; length_km?: number | null }
        Update: { code?: string; name?: string; length_km?: number | null }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          full_name: string
          phone: string
          role: UserRole
          road_access: RoadAccess
          active: boolean
          must_change_pin: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          full_name: string
          phone: string
          role?: UserRole
          road_access?: RoadAccess
          active?: boolean
          must_change_pin?: boolean
        }
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>
        Relationships: []
      }
      wage_rates: {
        Row: {
          id: number
          effective_from: string
          basic_rate: number
          grass_rate: number
          created_by: string | null
          created_at: string
        }
        Insert: { effective_from: string; basic_rate: number; grass_rate: number; created_by?: string | null }
        Update: Partial<Database['public']['Tables']['wage_rates']['Insert']>
        Relationships: []
      }
      labourers: {
        Row: {
          id: string
          road_code: string
          full_name: string
          phone: string | null
          active: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: { road_code: string; full_name: string; phone?: string | null }
        Update: { full_name?: string; phone?: string | null; active?: boolean }
        Relationships: []
      }
      statements: {
        Row: {
          id: string
          road_code: string
          week_ending: string
          section: string
          supervisor_name: string
          submitted_by: string
          status: StmtStatus
          basic_rate: number
          grass_rate: number
          labourer_count: number
          total_days: number
          total_grass_days: number
          total_basic: number
          total_allowance: number
          total_deduction: number
          total_net: number
          resubmission_of: string | null
          review_note: string | null
          reviewed_by: string | null
          reviewer_name: string | null
          reviewed_at: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      statement_lines: {
        Row: {
          id: string
          statement_id: string
          position: number
          labourer_id: string
          labourer_name: string
          mon: boolean
          tue: boolean
          wed: boolean
          thu: boolean
          fri: boolean
          sat: boolean
          grass_days: number
          deduction: number
          days: number
          basic: number
          allowance: number
          gross: number
          net: number
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'statement_lines_statement_id_fkey'
            columns: ['statement_id']
            isOneToOne: false
            referencedRelation: 'statements'
            referencedColumns: ['id']
          },
        ]
      }
      audit_log: {
        Row: {
          id: number
          at: string
          actor: string | null
          action: string
          entity: string | null
          entity_id: string | null
          details: Json | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: {
      labourer_last_seen: {
        Row: { labourer_id: string | null; last_week: string | null }
        Relationships: []
      }
    }
    Functions: {
      submit_statement: { Args: { p: Json }; Returns: string }
      review_statement: { Args: { p_id: string; p_decision: StmtStatus; p_note?: string | null }; Returns: undefined }
      add_wage_rate: { Args: { p_effective_from: string; p_basic: number; p_grass: number }; Returns: undefined }
      clear_must_change_pin: { Args: Record<PropertyKey, never>; Returns: undefined }
      dashboard_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
    }
    Enums: {
      user_role: UserRole
      road_access: RoadAccess
      stmt_status: StmtStatus
    }
    CompositeTypes: Record<string, never>
  }
}

type PublicTables = Database['public']['Tables']
export type Row<T extends keyof PublicTables> = PublicTables[T]['Row']
export type Profile = Row<'profiles'>
export type Road = Row<'roads'>
export type WageRate = Row<'wage_rates'>
export type Labourer = Row<'labourers'>
export type Statement = Row<'statements'>
export type StatementLine = Row<'statement_lines'>
export type AuditEntry = Row<'audit_log'>
export type Role = UserRole
export type RoadAccessValue = RoadAccess
export type Status = StmtStatus
