
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"chapter_id": string | null,"created_at": string,"id": string,"reason": string | null,"record_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"id"?: string,"reason"?: string | null,"record_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"id"?: string,"reason"?: string | null,"record_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"auth_throttle": {
                  Row: {
                    "blocked_until": string | null,"fail_count": number,"key": string,"window_started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until"?: string | null,"fail_count"?: number,"key": string,"window_started_at"?: string
                  }
                  Update: {
                    "blocked_until"?: string | null,"fail_count"?: number,"key"?: string,"window_started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"card_sequences": {
                  Row: {
                    "chapter_id": string,"next_number": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id": string,"next_number"?: number,"year": number
                  }
                  Update: {
                    "chapter_id"?: string,"next_number"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_sequences_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    }
                  ]
                },"chapters": {
                  Row: {
                    "branch_code": string,"id": string,"international": boolean,"name": string,"region": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_code": string,"id"?: string,"international"?: boolean,"name": string,"region": string
                  }
                  Update: {
                    "branch_code"?: string,"id"?: string,"international"?: boolean,"name"?: string,"region"?: string
                  }
                  Relationships: [
                    
                  ]
                },"consent_records": {
                  Row: {
                    "accepted_privacy": boolean,"accepted_terms": boolean,"created_at": string,"declaration": string,"guardian_consent": boolean,"guardian_name": string | null,"guardian_phone": string | null,"id": string,"member_id": string,"source": string,"typed_name": string,"version": string,"witnessed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_privacy": boolean,"accepted_terms": boolean,"created_at"?: string,"declaration": string,"guardian_consent"?: boolean,"guardian_name"?: string | null,"guardian_phone"?: string | null,"id"?: string,"member_id": string,"source"?: string,"typed_name": string,"version": string,"witnessed_by"?: string | null
                  }
                  Update: {
                    "accepted_privacy"?: boolean,"accepted_terms"?: boolean,"created_at"?: string,"declaration"?: string,"guardian_consent"?: boolean,"guardian_name"?: string | null,"guardian_phone"?: string | null,"id"?: string,"member_id"?: string,"source"?: string,"typed_name"?: string,"version"?: string,"witnessed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_records_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"deletion_requests": {
                  Row: {
                    "created_at": string,"id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"member_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deletion_requests_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fee_records": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"member_id": string,"receipt_no": string,"received_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"member_id": string,"receipt_no": string,"received_by": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"member_id"?: string,"receipt_no"?: string,"received_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fee_records_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_cards": {
                  Row: {
                    "id": string,"issued_at": string,"member_id": string,"membership_id": string,"revoked_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"issued_at"?: string,"member_id": string,"membership_id": string,"revoked_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "id"?: string,"issued_at"?: string,"member_id"?: string,"membership_id"?: string,"revoked_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_cards_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "alt_phone": string | null,"area_zone": string | null,"category": string,"chapter_id": string | null,"contact_check_note": string | null,"contact_checked_at": string | null,"contact_checked_by": string | null,"contact_visible": boolean,"country_of_residence": string | null,"created_at": string,"date_of_birth": string | null,"directory_opt_in": boolean,"education_level": string | null,"email": string | null,"form_date": string | null,"full_name": string,"guardian_consent": boolean,"guardian_name": string | null,"guardian_phone": string | null,"heard_via": string | null,"id": string,"languages": (string)[],"last_card_opened_at": string | null,"last_seen_at": string | null,"nationality": string | null,"occupation": string | null,"other_names": string | null,"paper_form_no": string | null,"paper_form_photo_path": string | null,"password_change_required": boolean,"phone": string,"photo_path": string | null,"position_held": string | null,"prior_fula_org": boolean | null,"prior_fula_org_name": string | null,"private_encrypted": string | null,"reads_fulfulde": boolean | null,"registered_by": string | null,"rejection_reason": string | null,"residence_district": string | null,"residence_region": string | null,"serve_areas": (string)[],"sex": string | null,"skills": (string)[],"status": string,"updated_at": string,"work_address": string | null,"workplace": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_phone"?: string | null,"area_zone"?: string | null,"category"?: string,"chapter_id"?: string | null,"contact_check_note"?: string | null,"contact_checked_at"?: string | null,"contact_checked_by"?: string | null,"contact_visible"?: boolean,"country_of_residence"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"directory_opt_in"?: boolean,"education_level"?: string | null,"email"?: string | null,"form_date"?: string | null,"full_name"?: string,"guardian_consent"?: boolean,"guardian_name"?: string | null,"guardian_phone"?: string | null,"heard_via"?: string | null,"id": string,"languages"?: (string)[],"last_card_opened_at"?: string | null,"last_seen_at"?: string | null,"nationality"?: string | null,"occupation"?: string | null,"other_names"?: string | null,"paper_form_no"?: string | null,"paper_form_photo_path"?: string | null,"password_change_required"?: boolean,"phone"?: string,"photo_path"?: string | null,"position_held"?: string | null,"prior_fula_org"?: boolean | null,"prior_fula_org_name"?: string | null,"private_encrypted"?: string | null,"reads_fulfulde"?: boolean | null,"registered_by"?: string | null,"rejection_reason"?: string | null,"residence_district"?: string | null,"residence_region"?: string | null,"serve_areas"?: (string)[],"sex"?: string | null,"skills"?: (string)[],"status"?: string,"updated_at"?: string,"work_address"?: string | null,"workplace"?: string | null
                  }
                  Update: {
                    "alt_phone"?: string | null,"area_zone"?: string | null,"category"?: string,"chapter_id"?: string | null,"contact_check_note"?: string | null,"contact_checked_at"?: string | null,"contact_checked_by"?: string | null,"contact_visible"?: boolean,"country_of_residence"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"directory_opt_in"?: boolean,"education_level"?: string | null,"email"?: string | null,"form_date"?: string | null,"full_name"?: string,"guardian_consent"?: boolean,"guardian_name"?: string | null,"guardian_phone"?: string | null,"heard_via"?: string | null,"id"?: string,"languages"?: (string)[],"last_card_opened_at"?: string | null,"last_seen_at"?: string | null,"nationality"?: string | null,"occupation"?: string | null,"other_names"?: string | null,"paper_form_no"?: string | null,"paper_form_photo_path"?: string | null,"password_change_required"?: boolean,"phone"?: string,"photo_path"?: string | null,"position_held"?: string | null,"prior_fula_org"?: boolean | null,"prior_fula_org_name"?: string | null,"private_encrypted"?: string | null,"reads_fulfulde"?: boolean | null,"registered_by"?: string | null,"rejection_reason"?: string | null,"residence_district"?: string | null,"residence_region"?: string | null,"serve_areas"?: (string)[],"sex"?: string | null,"skills"?: (string)[],"status"?: string,"updated_at"?: string,"work_address"?: string | null,"workplace"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "chapter_id": string | null,"id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id"?: string | null,"id"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "chapter_id"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_growth":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_member_action":
{ Args: { "action": string,"mid": string,"reason"?: string }; Returns: undefined
                           },
"approve_member":
{ Args: { "cid": string,"hash": string,"mid": string }; Returns: string
                           } |
{ Args: { "cid": string,"hash": string,"mid": string,"override_reason"?: string }; Returns: string
                           },
"can_admin":
{ Args: { "c": string }; Returns: boolean
                           },
"clear_password_change_required":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"complete_walk_in_registration":
{ Args: { "payload": Json }; Returns: string
                           },
"create_chapter":
{ Args: { "p_branch_code": string,"p_name": string,"p_reason"?: string,"p_region": string }; Returns: string
                           },
"log_admin_password_reset":
{ Args: { "note"?: string,"target_member": string }; Returns: undefined
                           },
"log_my_export":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mark_contact_checked":
{ Args: { "mid": string,"note"?: string }; Returns: undefined
                           },
"member_chapter_for_country":
{ Args: { "p_chapter_id": string,"p_country": string }; Returns: string
                           },
"process_deletion_request":
{ Args: { "target_member": string }; Returns: undefined
                           },
"public_member_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_member_fee":
{ Args: { "fee": number,"mid": string,"receipt": string }; Returns: undefined
                           },
"reissue_card":
{ Args: { "cid": string,"hash": string,"mid": string }; Returns: string
                           },
"save_optional_profile":
{ Args: { "payload": Json }; Returns: undefined
                           },
"save_registration":
{ Args: { "payload": Json,"submit"?: boolean }; Returns: string
                           },
"set_member_status":
{ Args: { "mid": string,"new_status": string,"reason"?: string }; Returns: undefined
                           },
"set_user_role":
{ Args: { "cid"?: string,"new_role": Database["public"]['Enums']["app_role"],"target_user": string }; Returns: undefined
                           },
"touch_card_open":
{ Args: { "hash": string }; Returns: undefined
                           },
"touch_member":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"update_chapter_code":
{ Args: { "cid": string,"code": string }; Returns: undefined
                           },
"verify_membership":
{ Args: { "hash": string }; Returns: {
              "category": string,"chapter": string,"full_name": string,"photo_path": string,"status": string
            }[]
                           }
          }
          Enums: {
            "app_role": "member"|"mentor"|"district_admin"|"super_admin"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["member", "mentor", "district_admin", "super_admin"]
          }
        }
} as const
