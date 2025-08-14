-- ==================================================
-- Base de datos (cámbiale el nombre si lo necesitas)
-- ==================================================
CREATE DATABASE IF NOT EXISTS pagos_fintech
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;
USE pagos_fintech;

-- ==================================================
-- Tabla 1: clientes
-- Columnas originales: Nombre del Cliente, Número de Identificación, Dirección, Teléfono, Correo Electrónico
-- ==================================================
CREATE TABLE clientes (
  id_cliente INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre_completo        VARCHAR(150) NOT NULL,
  numero_identificacion  VARCHAR(30)  NOT NULL,
  direccion              TEXT NULL,
  telefono               VARCHAR(40)  NULL,
  correo                 VARCHAR(150) NULL,
  creado_en              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_clientes_ident (numero_identificacion),
  UNIQUE KEY uq_clientes_correo (correo)
) ENGINE=InnoDB;

-- ==================================================
-- Tabla 2: plataformas
-- Columna original: Plataforma Utilizada
-- ==================================================
CREATE TABLE plataformas (
  id_plataforma TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre_plataforma VARCHAR(50) NOT NULL,
  creado_en         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_plataformas_nombre (nombre_plataforma)
) ENGINE=InnoDB;

-- ==================================================
-- Tabla 3: estados_transaccion
-- Columna original: Estado de la Transacción
-- ==================================================
CREATE TABLE estados_transaccion (
  id_estado TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre_estado VARCHAR(30) NOT NULL,
  creado_en     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_estados_nombre (nombre_estado)
) ENGINE=InnoDB;

-- ==================================================
-- Tabla 4: tipos_transaccion
-- Columna original: Tipo de Transacción
-- ==================================================
CREATE TABLE tipos_transaccion (
  id_tipo TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre_tipo VARCHAR(60) NOT NULL,
  creado_en   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tipos_nombre (nombre_tipo)
) ENGINE=InnoDB;

-- ==================================================
-- Tabla 5: facturas
-- Columnas originales: Número de Factura, Periodo de Facturación, Monto Facturado, Monto Pagado, Plataforma Utilizada
-- Nota: monto_pagado aquí es opcional; si prefieres 3FN estricta, puedes quitarlo y calcularlo desde transacciones.
-- ==================================================
CREATE TABLE facturas (
  id_factura INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  numero_factura      VARCHAR(30)   NOT NULL,
  periodo_facturacion CHAR(7)       NOT NULL,               -- 'YYYY-MM'
  monto_facturado     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  monto_pagado        DECIMAL(12,2) NULL,                   -- opcional (desnormalización consciente)
  id_plataforma       TINYINT UNSIGNED NOT NULL,
  creado_en           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_facturas_numero (numero_factura),
  KEY idx_fact_plataforma (id_plataforma),
  CONSTRAINT fk_fact_plataforma FOREIGN KEY (id_plataforma)
    REFERENCES plataformas (id_plataforma)
) ENGINE=InnoDB;

-- ==================================================
-- Tabla 6: transacciones
-- Columnas originales: ID de la Transacción, Fecha y Hora de la Transacción, Monto de la Transacción,
-- más las llaves foráneas a las otras tablas.
-- ==================================================
CREATE TABLE transacciones (
  id_transaccion INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  codigo_transaccion  VARCHAR(20)   NOT NULL,               -- Ej: TXN001
  fecha_hora          DATETIME      NOT NULL,
  monto_transaccion   DECIMAL(12,2) NOT NULL,

  id_estado  TINYINT UNSIGNED NOT NULL,
  id_tipo    TINYINT UNSIGNED NOT NULL,
  id_cliente INT UNSIGNED     NOT NULL,
  id_factura INT UNSIGNED     NOT NULL,
  id_plataforma TINYINT UNSIGNED NOT NULL,                  -- también guardamos la plataforma en la transacción

  creado_en     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uq_trans_cod (codigo_transaccion),
  KEY idx_tx_cliente (id_cliente),
  KEY idx_tx_estado (id_estado),
  KEY idx_tx_tipo (id_tipo),
  KEY idx_tx_factura (id_factura),
  KEY idx_tx_plataforma (id_plataforma),

  CONSTRAINT fk_tx_cliente   FOREIGN KEY (id_cliente)   REFERENCES clientes(id_cliente),
  CONSTRAINT fk_tx_estado    FOREIGN KEY (id_estado)    REFERENCES estados_transaccion(id_estado),
  CONSTRAINT fk_tx_tipo      FOREIGN KEY (id_tipo)      REFERENCES tipos_transaccion(id_tipo),
  CONSTRAINT fk_tx_factura   FOREIGN KEY (id_factura)   REFERENCES facturas(id_factura),
  CONSTRAINT fk_tx_plataforma FOREIGN KEY (id_plataforma) REFERENCES plataformas(id_plataforma)
) ENGINE=InnoDB;