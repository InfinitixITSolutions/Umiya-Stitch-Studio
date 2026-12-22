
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
            "accounts": {
                  Row: {
                    "alt_mobile": string | null,"created_at": string,"id": string,"mobile": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_mobile"?: string | null,"created_at"?: string,"id"?: string,"mobile": string
                  }
                  Update: {
                    "alt_mobile"?: string | null,"created_at"?: string,"id"?: string,"mobile"?: string
                  }
                  Relationships: [
                    
                  ]
                },"backup_runs": {
                  Row: {
                    "error": string | null,"file_name": string | null,"id": number,"ok": boolean,"ran_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"file_name"?: string | null,"id"?: never,"ok": boolean,"ran_at"?: string
                  }
                  Update: {
                    "error"?: string | null,"file_name"?: string | null,"id"?: never,"ok"?: boolean,"ran_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"garment_types": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"measurement_fields": {
                  Row: {
                    "archived_at": string | null,"choices": (string)[] | null,"created_at": string,"field_type": Database["public"]['Enums']["field_type"],"garment_type_id": string,"id": string,"label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"choices"?: (string)[] | null,"created_at"?: string,"field_type"?: Database["public"]['Enums']["field_type"],"garment_type_id": string,"id"?: string,"label": string,"sort_order"?: number
                  }
                  Update: {
                    "archived_at"?: string | null,"choices"?: (string)[] | null,"created_at"?: string,"field_type"?: Database["public"]['Enums']["field_type"],"garment_type_id"?: string,"id"?: string,"label"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_fields_garment_type_id_fkey"
      columns: ["garment_type_id"]
isOneToOne: false
      referencedRelation: "garment_types"
      referencedColumns: ["id"]
    }
                  ]
                },"measurement_sets": {
                  Row: {
                    "garment_type_id": string,"id": string,"order_id": string | null,"person_id": string,"taken_at": string,"values": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "garment_type_id": string,"id"?: string,"order_id"?: string | null,"person_id": string,"taken_at"?: string,"values"?: NonNullable<Json>
                  }
                  Update: {
                    "garment_type_id"?: string,"id"?: string,"order_id"?: string | null,"person_id"?: string,"taken_at"?: string,"values"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_sets_garment_type_id_fkey"
      columns: ["garment_type_id"]
isOneToOne: false
      referencedRelation: "garment_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "measurement_sets_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "due_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "measurement_sets_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "order_totals"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "measurement_sets_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "measurement_sets_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "person_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "measurement_sets_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "created_at": string,"delivered_at": string | null,"garment_type_id": string | null,"id": string,"item_name": string,"measurements": Json | null,"notes": string,"order_id": string,"person_id": string,"qty": number,"rate_paise": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delivered_at"?: string | null,"garment_type_id"?: string | null,"id"?: string,"item_name": string,"measurements"?: Json | null,"notes"?: string,"order_id": string,"person_id": string,"qty"?: number,"rate_paise"?: number,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"delivered_at"?: string | null,"garment_type_id"?: string | null,"id"?: string,"item_name"?: string,"measurements"?: Json | null,"notes"?: string,"order_id"?: string,"person_id"?: string,"qty"?: number,"rate_paise"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_garment_type_id_fkey"
      columns: ["garment_type_id"]
isOneToOne: false
      referencedRelation: "garment_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "due_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "order_totals"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "person_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "order_items_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "account_id": string,"adjustment_paise": number,"booking_date": string,"client_ref": string,"created_at": string,"delivery_date": string,"id": string,"notes": string,"slip_no": number,"status": Database["public"]['Enums']["order_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"adjustment_paise"?: number,"booking_date": string,"client_ref": string,"created_at"?: string,"delivery_date": string,"id"?: string,"notes"?: string,"slip_no": number,"status"?: Database["public"]['Enums']["order_status"],"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"adjustment_paise"?: number,"booking_date"?: string,"client_ref"?: string,"created_at"?: string,"delivery_date"?: string,"id"?: string,"notes"?: string,"slip_no"?: number,"status"?: Database["public"]['Enums']["order_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_audit": {
                  Row: {
                    "amount_paise": number,"deleted_at": string,"deleted_by": string | null,"id": string,"method": Database["public"]['Enums']["payment_method"],"note": string,"order_id": string,"paid_on": string,"payment_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"deleted_at"?: string,"deleted_by"?: string | null,"id"?: string,"method": Database["public"]['Enums']["payment_method"],"note"?: string,"order_id": string,"paid_on": string,"payment_id": string
                  }
                  Update: {
                    "amount_paise"?: number,"deleted_at"?: string,"deleted_by"?: string | null,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"note"?: string,"order_id"?: string,"paid_on"?: string,"payment_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_audit_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "due_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payment_audit_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "order_totals"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payment_audit_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_audit_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "person_orders"
      referencedColumns: ["order_id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"created_at": string,"id": string,"method": Database["public"]['Enums']["payment_method"],"note": string,"order_id": string,"paid_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"note"?: string,"order_id": string,"paid_on"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"note"?: string,"order_id"?: string,"paid_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "due_orders"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "order_totals"
      referencedColumns: ["order_id"]
    },{
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "person_orders"
      referencedColumns: ["order_id"]
    }
                  ]
                },"people": {
                  Row: {
                    "account_id": string,"archived_at": string | null,"created_at": string,"customer_no": number,"id": string,"name": string,"notes": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"archived_at"?: string | null,"created_at"?: string,"customer_no"?: number,"id"?: string,"name": string,"notes"?: string
                  }
                  Update: {
                    "account_id"?: string,"archived_at"?: string | null,"created_at"?: string,"customer_no"?: number,"id"?: string,"name"?: string,"notes"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "people_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shop_settings": {
                  Row: {
                    "address": string,"id": number,"name": string,"next_slip_start": number,"phone": string,"print_enabled": boolean,"share_enabled": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string,"id"?: number,"name": string,"next_slip_start"?: number,"phone"?: string,"print_enabled"?: boolean,"share_enabled"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string,"id"?: number,"name"?: string,"next_slip_start"?: number,"phone"?: string,"print_enabled"?: boolean,"share_enabled"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "due_orders": {
                  Row: {
                    "account_id": string,"balance_paise": number | null,"delivery_date": string,"mobile": string,"names": (string)[] | null,"order_id": string,"slip_no": number,"status": Database["public"]['Enums']["order_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "orders_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    }
                  ]
                },"order_totals": {
                  Row: {
                    "adjustment_paise": number,"balance_paise": number | null,"items_paise": number | null,"order_id": string,"paid_paise": number | null,"total_paise": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"person_current_measurements": {
                  Row: {
                    "garment_type_id": string,"measurement_set_id": string,"person_id": string,"taken_at": string,"values": NonNullable<Json>
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "measurement_sets_garment_type_id_fkey"
      columns: ["garment_type_id"]
isOneToOne: false
      referencedRelation: "garment_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "measurement_sets_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"person_orders": {
                  Row: {
                    "balance_paise": number | null,"booking_date": string,"delivery_date": string,"order_id": string,"paid_paise": number | null,"person_id": string,"slip_no": number,"status": Database["public"]['Enums']["order_status"],"total_paise": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "order_items_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "add_field":
{ Args: { "p_choices": (string)[],"p_garment_type_id": string,"p_label": string,"p_type": Database["public"]['Enums']["field_type"] }; Returns: string
                           },
"add_garment":
{ Args: { "p_name": string }; Returns: string
                           },
"add_payment":
{ Args: { "p_amount_paise": number,"p_method": Database["public"]['Enums']["payment_method"],"p_note": string,"p_order_id": string,"p_paid_on": string }; Returns: string
                           },
"add_person":
{ Args: { "p_account_id": string,"p_name": string }; Returns: {
              "customer_no": number,"person_id": string
            }[]
                           },
"create_customer":
{ Args: { "p_alt_mobile"?: string,"p_mobile": string,"p_name": string }; Returns: {
              "account_id": string,"customer_no": number,"person_id": string
            }[]
                           },
"create_order":
{ Args: { "p_account_id": string,"p_adjustment_paise": number,"p_advance_method": Database["public"]['Enums']["payment_method"],"p_advance_paise": number,"p_booking_date": string,"p_client_ref": string,"p_delivery_date": string,"p_items": Json,"p_notes": string }; Returns: {
              "order_id": string,"slip_no": number
            }[]
                           },
"delete_order":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"delete_payment":
{ Args: { "p_payment_id": string }; Returns: undefined
                           },
"fields_in_use":
{ Args: { "p_garment_type_id": string }; Returns: (string)[]
                           },
"is_shop_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"mark_item_delivered":
{ Args: { "p_delivered": boolean,"p_item_id": string }; Returns: undefined
                           },
"measurement_value_ok":
{ Args: { "p_type": Database["public"]['Enums']["field_type"],"p_value": Json }; Returns: boolean
                           },
"move_person":
{ Args: { "p_person_id": string,"p_target_mobile": string }; Returns: string
                           },
"next_slip_no":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"reorder_fields":
{ Args: { "p_garment_type_id": string,"p_ids": (string)[] }; Returns: undefined
                           },
"reorder_garments":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"save_measurements":
{ Args: { "p_garment_type_id": string,"p_order_id"?: string,"p_person_id": string,"p_values": Json }; Returns: string
                           },
"search_customers":
{ Args: { "p_kind": string,"p_limit"?: number,"p_value": string }; Returns: {
              "account_id": string,"alt_mobile": string,"customer_no": number,"last_order_date": string,"last_slip_no": number,"mobile": string,"name": string,"person_id": string
            }[]
                           },
"set_order_status":
{ Args: { "p_order_id": string,"p_status": Database["public"]['Enums']["order_status"] }; Returns: undefined
                           },
"set_slip_start":
{ Args: { "p_next": number }; Returns: undefined
                           },
"update_field":
{ Args: { "p_choices": (string)[],"p_field_id": string,"p_label": string,"p_type": Database["public"]['Enums']["field_type"] }; Returns: undefined
                           },
"update_order":
{ Args: { "p_adjustment_paise": number,"p_booking_date": string,"p_delivery_date": string,"p_items": Json,"p_notes": string,"p_order_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "field_type": "number"|"text"|"choice","order_status": "booked"|"ready"|"delivered"|"cancelled","payment_method": "cash"|"upi"|"other"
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
            "field_type": ["number", "text", "choice"],"order_status": ["booked", "ready", "delivered", "cancelled"],"payment_method": ["cash", "upi", "other"]
          }
        }
} as const
