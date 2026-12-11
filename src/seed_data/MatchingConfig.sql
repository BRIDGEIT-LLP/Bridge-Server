-- Matching-engine scoring values. Run once per environment, after the migration that creates matching_config.
-- Safe to re-run: existing values are not overwritten. Each *_WEIGHTS group must total 100.

INSERT INTO public.matching_config (config_group, config_key, config_value, description, created_at, is_deleted)
SELECT v.config_group, v.config_key, v.config_value, v.description, now(), false
FROM (VALUES
    ('STARTUP_INVESTOR_WEIGHTS', 'sector', 25, 'Points for matching sectors'),
    ('STARTUP_INVESTOR_WEIGHTS', 'intent', 20, 'Points for compatible intents'),
    ('STARTUP_INVESTOR_WEIGHTS', 'stage', 20, 'Points for the investor backing the startup''s funding stage'),
    ('STARTUP_INVESTOR_WEIGHTS', 'revenue', 20, 'Points for funding ask vs cheque size'),
    ('STARTUP_INVESTOR_WEIGHTS', 'geo', 10, 'Points for location'),
    ('STARTUP_INVESTOR_WEIGHTS', 'completeness', 5, 'Points for a complete profile'),
    ('B2B_B2B_WEIGHTS', 'sector', 25, 'Points for matching sectors'),
    ('B2B_B2B_WEIGHTS', 'intent', 20, 'Points for compatible intents'),
    ('B2B_B2B_WEIGHTS', 'geo', 15, 'Points for location'),
    ('B2B_B2B_WEIGHTS', 'revenue', 15, 'Points for similar revenue bands'),
    ('B2B_B2B_WEIGHTS', 'moq', 10, 'Points for similar minimum order quantities'),
    ('B2B_B2B_WEIGHTS', 'completeness', 10, 'Points for a complete profile'),
    ('B2B_B2B_WEIGHTS', 'exportReady', 5, 'Points for export readiness'),
    ('REGION_SCORES', 'match', 1, 'Share of location points: regions match'),
    ('REGION_SCORES', 'oneWay', 0.7, 'Share of location points: B2B, only one side sells in the other''s region'),
    ('REGION_SCORES', 'unknown', 0.5, 'Share of location points: state or regions not filled in'),
    ('REGION_SCORES', 'b2bMismatch', 0.3, 'Share of location points: B2B, regions do not match'),
    ('REGION_SCORES', 'mismatch', 0, 'Share of location points: startup outside the investor''s regions'),
    ('GEO_SCORES', 'sameCountry', 1, 'Share of location points: same country'),
    ('GEO_SCORES', 'sameContinent', 0.6, 'Share of location points: same continent, different country'),
    ('GEO_SCORES', 'international', 0.3, 'Share of location points: different continents'),
    ('GENERAL', 'minRoundShare', 0.1, 'Share of the ask an investor''s largest cheque must cover for full funding points'),
    ('GENERAL', 'matchesLimit', 10, 'Number of matches shown')
) AS v(config_group, config_key, config_value, description)
ON CONFLICT (config_group, config_key) WHERE is_deleted = false DO NOTHING;
