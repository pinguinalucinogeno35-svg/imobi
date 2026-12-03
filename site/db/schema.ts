import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const properties=sqliteTable("properties",{id:text("id").primaryKey(),code:text("code").notNull().unique(),status:text("status").notNull(),data:text("data").notNull(),revision:integer("revision").notNull().default(1),updatedAt:text("updated_at").notNull(),updatedBy:text("updated_by").notNull()});
export const media=sqliteTable("media",{id:text("id").primaryKey(),mime:text("mime").notNull(),size:integer("size").notNull(),createdBy:text("created_by").notNull(),createdAt:text("created_at").notNull()});
export const audit=sqliteTable("audit",{id:text("id").primaryKey(),propertyId:text("property_id").notNull(),action:text("action").notNull(),actor:text("actor").notNull(),createdAt:text("created_at").notNull()});

export const arboProperties=sqliteTable("arbo_properties",{code:text("code").primaryKey(),position:integer("position").notNull(),summary:text("summary").notNull(),data:text("data").notNull(),syncedAt:text("synced_at").notNull()});
