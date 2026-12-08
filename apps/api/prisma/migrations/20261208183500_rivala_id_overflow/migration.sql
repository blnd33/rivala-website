-- Keep zero padding to 6 digits but never truncate IDs beyond RVL-999999.
CREATE OR REPLACE FUNCTION rivala_id() RETURNS text AS $$
  SELECT 'RVL-' || CASE WHEN n < 1000000 THEN lpad(n::text, 6, '0') ELSE n::text END
  FROM nextval('rivala_id_seq') AS n;
$$ LANGUAGE sql VOLATILE;
