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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          chapter_id: string | null
          created_at: string
          id: string
          record_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          chapter_id?: string | null
          created_at?: string
          id?: string
          record_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          chapter_id?: string | null
          created_at?: string
          id?: string
          record_id?: string | null
        }
        Relationships: []
      }
      card_sequences: {
        Row: {
          chapter_id: string
          next_number: number
          year: number
        }
        ComputedFields: never
        Insert: {
          chapter_id: string
          next_number?: number
          year: number
        }
        Update: {
          chapter_id?: string
          next_number?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "card_sequences_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
        ]
      }
      chapters: {
        Row: {
          branch_code: string
          id: string
          name: string
          region: string
        }
        ComputedFields: never
        Insert: {
          branch_code: string
          id?: string
          name: string
          region: string
        }
        Update: {
          branch_code?: string
          id?: string
          name?: string
          region?: string
        }
        Relationships: []
      }
      consent_records: {
        Row: {
          accepted_privacy: boolean
          accepted_terms: boolean
          created_at: string
          declaration: string
          guardian_consent: boolean
          guardian_name: string | null
          guardian_phone: string | null
          id: string
          member_id: string
          typed_name: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_privacy: boolean
          accepted_terms: boolean
          created_at?: string
          declaration: string
          guardian_consent?: boolean
          guardian_name?: string | null
          guardian_phone?: string | null
          id?: string
          member_id: string
          typed_name: string
          version: string
        }
        Update: {
          accepted_privacy?: boolean
          accepted_terms?: boolean
          created_at?: string
          declaration?: string
          guardian_consent?: boolean
          guardian_name?: string | null
          guardian_phone?: string | null
          id?: string
          member_id?: string
          typed_name?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_records_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      deletion_requests: {
        Row: {
          created_at: string
          id: string
          member_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          member_id: string
        }
        Update: {
          created_at?: string
          id?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deletion_requests_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_records: {
        Row: {
          amount: number
          created_at: string
          id: string
          member_id: string
          receipt_no: string
          received_by: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          member_id: string
          receipt_no: string
          received_by: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          member_id?: string
          receipt_no?: string
          received_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_records_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_cards: {
        Row: {
          id: string
          issued_at: string
          member_id: string
          membership_id: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          id: string
          issued_at?: string
          member_id: string
          membership_id: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          id?: string
          issued_at?: string
          member_id?: string
          membership_id?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_cards_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          area_zone: string
          category: string
          chapter_id: string | null
          contact_visible: boolean
          created_at: string
          date_of_birth: string | null
          directory_opt_in: boolean
          education_level: string | null
          full_name: string
          heard_via: string | null
          id: string
          languages: string[]
          last_seen_at: string | null
          occupation: string | null
          other_names: string | null
          paper_form_no: string | null
          phone: string
          photo_path: string | null
          private_encrypted: string | null
          registered_by: string | null
          rejection_reason: string | null
          sex: string | null
          skills: string[]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          area_zone?: string
          category?: string
          chapter_id?: string | null
          contact_visible?: boolean
          created_at?: string
          date_of_birth?: string | null
          directory_opt_in?: boolean
          education_level?: string | null
          full_name?: string
          heard_via?: string | null
          id: string
          languages?: string[]
          last_seen_at?: string | null
          occupation?: string | null
          other_names?: string | null
          paper_form_no?: string | null
          phone?: string
          photo_path?: string | null
          private_encrypted?: string | null
          registered_by?: string | null
          rejection_reason?: string | null
          sex?: string | null
          skills?: string[]
          status?: string
          updated_at?: string
        }
        Update: {
          area_zone?: string
          category?: string
          chapter_id?: string | null
          contact_visible?: boolean
          created_at?: string
          date_of_birth?: string | null
          directory_opt_in?: boolean
          education_level?: string | null
          full_name?: string
          heard_via?: string | null
          id?: string
          languages?: string[]
          last_seen_at?: string | null
          occupation?: string | null
          other_names?: string | null
          paper_form_no?: string | null
          phone?: string
          photo_path?: string | null
          private_encrypted?: string | null
          registered_by?: string | null
          rejection_reason?: string | null
          sex?: string | null
          skills?: string[]
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          chapter_id: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chapter_id?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          chapter_id?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_growth: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_member_action: {
        Args: { action: string; mid: string; reason?: string }
        Returns: undefined
      }
      approve_member: {
        Args: { cid: string; hash: string; mid: string }
        Returns: string
      }
      can_admin: { Args: { c: string }; Returns: boolean }
      log_my_export: { Args: Record<PropertyKey, never>; Returns: undefined }
      public_member_count: { Args: Record<PropertyKey, never>; Returns: number }
      record_member_fee: {
        Args: { fee: number; mid: string; receipt: string }
        Returns: undefined
      }
      save_optional_profile: { Args: { payload: Json }; Returns: undefined }
      save_registration: {
        Args: { payload: Json; submit?: boolean }
        Returns: string
      }
      touch_member: { Args: Record<PropertyKey, never>; Returns: undefined }
      update_chapter_code: {
        Args: { cid: string; code: string }
        Returns: undefined
      }
      verify_membership: {
        Args: { hash: string }
        Returns: {
          category: string
          chapter: string
          full_name: string
          photo_path: string
          status: string
        }[]
      }
    }
    Enums: {
      app_role: "member" | "mentor" | "district_admin" | "super_admin"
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
      app_role: ["member", "mentor", "district_admin", "super_admin"],
    },
  },
} as const
