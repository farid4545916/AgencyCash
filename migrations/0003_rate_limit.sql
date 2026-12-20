-- Limiteur de débit applicatif (connexion, inscription, réinitialisation).
-- Les actions serveur appellent Better Auth directement : son limiteur HTTP intégré
-- ne les couvre pas, d'où cette table.
CREATE TABLE app_rate_limit (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL      -- millisecondes epoch
);
CREATE INDEX idx_app_rate_limit_window ON app_rate_limit (window_start);
