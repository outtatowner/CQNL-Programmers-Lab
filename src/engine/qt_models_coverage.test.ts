import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QT_ELEMENT_CATALOG } from './qt_wysiwyg';
import { getNativeBindingForQtClass } from './cqnl_native';
import { getQtBlockModelSpec } from '../components/qtWidgetBlockModels';
import { getSensorModelSpec } from '../components/sensorBlockModels';

describe('Unique Qt<T> 3D block coverage', () => {
  it('maps every QT_ELEMENT_CATALOG class to a multi-part 3D block spec (UI or hardware)', () => {
    const missing: string[] = [];
    const lowPart: string[] = [];

    for (const item of QT_ELEMENT_CATALOG) {
      const uiSpec = getQtBlockModelSpec(item.qtClass);
      if (uiSpec) {
        if (uiSpec.partCount < 4 || !uiSpec.silhouetteTag) {
          lowPart.push(`${item.qtClass}(parts=${uiSpec.partCount})`);
        }
        continue;
      }

      const hwBinding = getNativeBindingForQtClass(item.qtClass);
      const hwSpec = hwBinding ? getSensorModelSpec(hwBinding.partId) : null;
      if (!hwSpec) {
        missing.push(item.qtClass);
      } else if (hwSpec.partCount < 4 || !hwSpec.silhouetteTag) {
        lowPart.push(`${item.qtClass}:${hwSpec.partId}(parts=${hwSpec.partCount})`);
      }
    }

    assert.deepEqual(missing, []);
    assert.deepEqual(lowPart, []);
  });
});
