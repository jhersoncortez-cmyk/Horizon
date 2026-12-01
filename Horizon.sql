CREATE TABLE IF NOT EXISTS lotes_productos (
    id SERIAL PRIMARY KEY,
    producto VARCHAR(20) NOT NULL,               -- 'platano' o 'pimiento'
    modalidad_venta VARCHAR(20) NOT NULL,        -- 'mano', 'kilo' o 'unidad'
    costo_lote DECIMAL(10,2) NOT NULL,           -- Costo total del lote (S/)
    cantidad_kg DECIMAL(10,2) NOT NULL,          -- Cantidad en kg del lote
    costo_unitario DECIMAL(10,2) NOT NULL,       -- Costo calculado por kg / mano / unidad
    precio_venta DECIMAL(10,2) NOT NULL,         -- Precio de venta estándar (S/)
    precio_sugerido DECIMAL(10,2),               -- Precio ajustado según maduración/gases
    estado_calidad VARCHAR(30),                  -- 'verde', 'optimo', 'maduro_promo', 'descomposicion'
    etileno_ppm DECIMAL(10,2) DEFAULT 0,         -- Lectura de gas / MQ-135
    mq3_valor DECIMAL(10,2) DEFAULT 0,           -- Lectura de sensor MQ-3
    producto_detectado VARCHAR(50),              -- Etiqueta detectada por IA desde ESP32-CAM
    confianza_ia DECIMAL(5,2),                   -- Confianza (0 a 100)
    similitud_bd DECIMAL(5,2),                   -- Porcentaje de similitud con imagen en BD
    imagen_url TEXT,                             -- URL o ruta relativa de imagen
    imagen_base64 TEXT,                          -- Imagen en base64
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS precio_sugerido DECIMAL(10,2);
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS estado_calidad VARCHAR(30);
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS mq3_valor DECIMAL(10,2) DEFAULT 0;
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS producto_detectado VARCHAR(50);
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS confianza_ia DECIMAL(5,2);
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS similitud_bd DECIMAL(5,2);
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS imagen_url TEXT;
ALTER TABLE lotes_productos ADD COLUMN IF NOT EXISTS imagen_base64 TEXT;

CREATE TABLE IF NOT EXISTS referencias_estado (
    id SERIAL PRIMARY KEY,
    producto VARCHAR(20) NOT NULL,               -- 'platano' o 'pimiento'
    etapa_estado VARCHAR(30) NOT NULL,           -- 'verde', 'optimo', 'maduro_promo', 'descomposicion'
    descripcion VARCHAR(120),
    archivo_local VARCHAR(255),                  -- Ej: 'referencias/platano/verde_1.jpg'
    imagen_base64 TEXT NOT NULL,                 -- Imagen de referencia guardada en BD
    histograma_json TEXT NOT NULL,               -- Firma de color/textura precalculada para comparar rápido
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);