ALTER TABLE app_user
    ADD COLUMN sync_version BIGINT      NOT NULL DEFAULT 0,
    ADD COLUMN updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN deleted_at   TIMESTAMPTZ;

CREATE TRIGGER trg_app_user_sync
    BEFORE INSERT OR UPDATE ON app_user
    FOR EACH ROW EXECUTE FUNCTION sync_touch();

-- Asigna versión a los usuarios que ya existen
UPDATE app_user SET username = username;