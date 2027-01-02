import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CQNL_NATIVE_BINDINGS } from './cqnl_native';
import { getSensorModelSpec } from '../components/sensorBlockModels';
import { EXTENDED_SENSOR_QT_CLASSES } from '../components/SensorQtFaces';

const CORE_QT_HARDWARE_CLASSES = new Set([
  'QUltrasonicSensor',
  'QThermistorSensor',
  'QPhotoresistorSensor',
  'QJoystickInput',
  'QPotentiometerDial',
  'QHardwareButton',
  'QLcd1602Display',
  'QSevenSegDisplay',
  'QLedBarGraph',
  'QRgbLedIndicator',
  'QStatusLed',
  'QSpiTftDisplay',
  'QOled128x64Display',
  'QServoGauge',
  'QDcMotorDrive',
  'QBuzzerOutput',
  'QShiftReg74hc595',
  'QCameraModule',
  'QWiFiClient',
  'QHttpRequest',
  'QWebSocket',
  'QMqttClient',
  'QBleGatt',
  'QMeshPeer',
]);

describe('Unique sensor 3D blocks & Qt<T> face coverage', () => {
  it('maps every CQNL_NATIVE_BINDINGS partId to a unique multi-part 3D block spec', () => {
    const missing: string[] = [];
    const lowPart: string[] = [];
    for (const b of CQNL_NATIVE_BINDINGS) {
      const spec = getSensorModelSpec(b.partId);
      if (!spec) {
        missing.push(b.partId);
      } else if (spec.partCount < 4 || !spec.silhouetteTag) {
        lowPart.push(`${b.partId}(parts=${spec.partCount})`);
      }
    }
    assert.deepEqual(missing, []);
    assert.deepEqual(lowPart, []);
  });

  it('covers every CQNL_NATIVE_BINDINGS qtClass in either core renderer or SensorQtFaces', () => {
    const uncovered: string[] = [];
    for (const b of CQNL_NATIVE_BINDINGS) {
      if (
        !CORE_QT_HARDWARE_CLASSES.has(b.qtClass) &&
        !EXTENDED_SENSOR_QT_CLASSES.has(b.qtClass)
      ) {
        uncovered.push(`${b.partId}:${b.qtClass}`);
      }
    }
    assert.deepEqual(uncovered, []);
  });
});
