-- Planes creados antes del cambio: reemplaza el beneficio antiguo por uno neutro.
-- Solo toca ese texto exacto; el resto de los beneficios queda igual y en el mismo orden.
UPDATE "fans_tiers"
SET "perks_json" = (
  SELECT jsonb_agg(
    CASE WHEN elem = '"Feed exclusivo sin censura del carril"'::jsonb
      THEN '"Contenido exclusivo para suscriptores"'::jsonb
      ELSE elem END
    ORDER BY ord)
  FROM jsonb_array_elements("perks_json") WITH ORDINALITY AS t(elem, ord)
)
WHERE "perks_json" @> '["Feed exclusivo sin censura del carril"]'::jsonb;
