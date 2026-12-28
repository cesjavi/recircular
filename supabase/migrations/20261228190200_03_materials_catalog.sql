-- ============================================================================
-- ReCircular — Migración 03: Catálogo inicial de materiales (referencia)
-- Prioridad piloto CABA: orgánicos limpios separados en origen.
-- Materiales prohibidos se registran explícitamente como disabled/prohibited.
-- ============================================================================

INSERT INTO public.materials (code, stream, label, description, risk_level, enabled)
VALUES
  -- Orgánicos admitidos inicialmente (piloto CABA)
  (
    'vegetable_scraps',
    'organic',
    'Restos vegetales crudos',
    'Cáscaras y restos limpios de frutas y verduras sin cocinar ni aceites.',
    'low',
    true
  ),
  (
    'coffee_grounds',
    'organic',
    'Borra de café',
    'Borra de café separada en origen, sin filtros plásticos ni cápsulas.',
    'low',
    true
  ),
  (
    'yerba_mate',
    'organic',
    'Yerba mate usada',
    'Yerba mate escurrida y limpia, sin colillas ni envoltorios.',
    'low',
    true
  ),
  (
    'dry_leaves',
    'organic',
    'Hojas secas y poda fina',
    'Material estructurante seco (carbono) apto según reglas de cada sitio.',
    'low',
    true
  ),

  -- Materiales explícitamente excluidos del circuito MVP
  (
    'mixed_organics',
    'organic',
    'Orgánicos mezclados',
    'Excluido: residuos orgánicos mezclados con fracción común o de contenedores.',
    'prohibited',
    false
  ),
  (
    'meat_fish_dairy',
    'organic',
    'Carne, pescado y lácteos',
    'Excluido del MVP por riesgo sanitario y atracción de vectores.',
    'prohibited',
    false
  ),
  (
    'oils_grease',
    'organic',
    'Aceites y grasas',
    'Excluido del circuito de compostaje domiciliario y comunitario.',
    'prohibited',
    false
  ),
  (
    'sanitary_pet_waste',
    'organic',
    'Residuos sanitarios y excrementos',
    'Prohibido por riesgo biológico y sanitario.',
    'prohibited',
    false
  ),
  (
    'hazardous_chemicals',
    'organic',
    'Químicos o residuos peligrosos',
    'Prohibido: químicos, solventes, pilas, medicamentos o materiales tóxicos.',
    'prohibited',
    false
  ),

  -- Reciclables secos (catálogo preparado; operación habilitada post-piloto orgánico)
  (
    'cardboard_paper',
    'dry',
    'Cartón y papel limpios',
    'Cartón corrugado y papel secos, sin grasa ni humedad.',
    'low',
    true
  ),
  (
    'clean_plastics',
    'dry',
    'Plásticos limpios y secos',
    'Envases plásticos enjuagados y secos según aceptación de la cooperativa.',
    'low',
    true
  ),
  (
    'glass_containers',
    'dry',
    'Vidrio entero',
    'Botellas y frascos enteros limpios; manipular con protección.',
    'medium',
    true
  ),
  (
    'clean_metals',
    'dry',
    'Metales y latas',
    'Latas de aluminio y hojalata limpias y secas.',
    'low',
    true
  ),

  -- Reutilización de objetos (catálogo preparado; sin garantía de retiro)
  (
    'reusable_furniture',
    'reuse',
    'Muebles recuperables',
    'Objetos de mobiliario reutilizables con vencimiento corto; sin garantía de retiro.',
    'medium',
    true
  ),
  (
    'reusable_household',
    'reuse',
    'Objetos de hogar reutilizables',
    'Elementos reutilizables sin sustancias peligrosas ni datos personales visibles.',
    'low',
    true
  )
ON CONFLICT (code) DO NOTHING;
