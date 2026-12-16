ALTER TABLE "messages" ADD COLUMN "turn_id" UUID;

CREATE INDEX "chats_user_id_updated_at_id_idx" ON "chats"("user_id", "updated_at", "id");
CREATE INDEX "messages_chat_id_created_at_id_idx" ON "messages"("chat_id", "created_at", "id");
CREATE UNIQUE INDEX "messages_turn_id_role_key" ON "messages"("turn_id", "role");
