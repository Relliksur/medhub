-- Campos de perfil do usuário (a Base44 os guardava em user.data via updateMe).
ALTER TABLE "User" ADD COLUMN "display_name" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
