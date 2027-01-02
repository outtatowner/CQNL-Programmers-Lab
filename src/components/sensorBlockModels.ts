import * as THREE from 'three';
import { getNativeBindingForPart, type CqnlHardwareKind } from '../engine/cqnl_native';
import type { HolonBlockMeta } from '../engine/voxel_world';

/**
 * Unique composite procedural 3D hardware block designs for every sensor,
 * display, actuator, audio module, IC, board peripheral, and network radio
 * in `CQNL_NATIVE_BINDINGS`.
 *
 * Every assembled `THREE.Group`:
 *   - Fits strictly inside `[-0.47, 0.47]^3` (max extent 0.94 inside a 1x1x1 voxel cell)
 *   - Uses 4–12 distinct silhouette parts across PCB/chassis, hero hardware feature,
 *     and metallic pins/optics/accents with PBR roughness/metalness contrast
 *   - Marks shared cached geometries `ownsGeo: false` and unique materials `ownsMat: true`
 *     (only on the first mesh using each material) so disposal never double-frees.
 */

export type SensorModelArchetype =
  | 'hcsr04_twin_sonar'
  | 'ntc_bead_probe'
  | 'ldr_cds_cell'
  | 'joystick_gimbal'
  | 'pot_trim_knob'
  | 'tactile_push_btn'
  | 'dht11_louver'
  | 'dht22_louver_wide'
  | 'bme280_baro_can'
  | 'bmp280_rect_can'
  | 'sht31_ptfe_cap'
  | 'sht40_micro_win'
  | 'ds18b20_steel_probe'
  | 'sgp30_mox_can'
  | 'ens160_dual_gas'
  | 'ccs811_slot_lid'
  | 'mq2_mesh_dome'
  | 'mq135_mesh_tall'
  | 'soil_fork_probe'
  | 'water_ladder_pcb'
  | 'mpu6050_imu_axes'
  | 'icm20948_compass_imu'
  | 'bno055_fusion_imu'
  | 'vl53l0x_tof_dual'
  | 'vl53l1x_tof_hood'
  | 'pir_fresnel_dome'
  | 'ld2410_radar_patch'
  | 'ec11_rotary_shaft'
  | 'cap_touch_spiral'
  | 'hall_magnet_probe'
  | 'gps_patch_ceramic'
  | 'bh1750_lux_dome'
  | 'tcs34725_rgb_sensor'
  | 'ina219_shunt_meter'
  | 'ina226_shunt_wide'
  | 'ads1115_adc_4ch'
  | 'hx711_load_bridge'
  | 'lcd1602_bezel'
  | 'seg7_digit_block'
  | 'led_bar_10seg'
  | 'rgb_led_diffused'
  | 'single_led_5mm'
  | 'tft_panel_rect'
  | 'tft_panel_round'
  | 'oled_strip_glass'
  | 'epaper_matte_frame'
  | 'ws2812b_pixel_grid'
  | 'max7219_dot_matrix'
  | 'tm1637_4digit_tube'
  | 'touch_glass_pad'
  | 'servo_sg90_horn'
  | 'dc_motor_can'
  | 'dip16_hbridge_ic'
  | 'piezo_buzzer_drum'
  | 'dynamic_speaker_cone'
  | 'dip16_shift_ic'
  | 'ov2640_cam_barrel'
  | 'microsd_slot_metal'
  | 'radio_wifi_dipole'
  | 'radio_protocol_node'
  | 'radio_ble_beacon'
  | 'radio_mesh_ring';

export interface SensorModelSpec {
  partId: string;
  archetype: SensorModelArchetype;
  pcbHex: string;
  accentHex: string;
  metalHex: string;
  partCount: number;
  silhouetteTag: string;
}

const PART_ARCHETYPE_MAP: Record<string, Omit<SensorModelSpec, 'partId'>> = {
  // Original 6 Freenove Sensors
  ultrasonic_hcsr04: { archetype: 'hcsr04_twin_sonar', pcbHex: '#1D4ED8', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Twin Sonar' },
  thermistor_ntc: { archetype: 'ntc_bead_probe', pcbHex: '#0F172A', accentHex: '#FB7185', metalHex: '#D97706', partCount: 6, silhouetteTag: 'NTC Bead' },
  photoresistor_ldr: { archetype: 'ldr_cds_cell', pcbHex: '#1E293B', accentHex: '#F59E0B', metalHex: '#C2410C', partCount: 5, silhouetteTag: 'CdS Optical' },
  joystick: { archetype: 'joystick_gimbal', pcbHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#94A3B8', partCount: 7, silhouetteTag: '2-Axis Stick' },
  potentiometer: { archetype: 'pot_trim_knob', pcbHex: '#0284C7', accentHex: '#F59E0B', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Rotary Trim' },
  push_button: { archetype: 'tactile_push_btn', pcbHex: '#334155', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Tactile SW' },

  // Environmental & Air Quality (14)
  dht11: { archetype: 'dht11_louver', pcbHex: '#0284C7', accentHex: '#7DD3FC', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Blue Louver' },
  dht22: { archetype: 'dht22_louver_wide', pcbHex: '#E2E8F0', accentHex: '#0EA5E9', metalHex: '#94A3B8', partCount: 8, silhouetteTag: 'AM2302 Vent' },
  bme280: { archetype: 'bme280_baro_can', pcbHex: '#4C1D95', accentHex: '#10B981', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Vented Baro' },
  bmp280: { archetype: 'bmp280_rect_can', pcbHex: '#5B21B6', accentHex: '#34D399', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Rect Baro' },
  sht31: { archetype: 'sht31_ptfe_cap', pcbHex: '#15803D', accentHex: '#34D399', metalHex: '#F8FAFC', partCount: 6, silhouetteTag: 'PTFE Hygro' },
  sht40: { archetype: 'sht40_micro_win', pcbHex: '#0F766E', accentHex: '#2DD4BF', metalHex: '#FBBF24', partCount: 6, silhouetteTag: 'Micro Hygro' },
  ds18b20: { archetype: 'ds18b20_steel_probe', pcbHex: '#0F172A', accentHex: '#F43F5E', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Steel Probe' },
  sgp30: { archetype: 'sgp30_mox_can', pcbHex: '#1E293B', accentHex: '#10B981', metalHex: '#D97706', partCount: 7, silhouetteTag: 'MOX Cavity' },
  ens160: { archetype: 'ens160_dual_gas', pcbHex: '#064E3B', accentHex: '#34D399', metalHex: '#94A3B8', partCount: 7, silhouetteTag: 'Dual Gas' },
  ccs811: { archetype: 'ccs811_slot_lid', pcbHex: '#881337', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Slotted Gas' },
  mq2_gas: { archetype: 'mq2_mesh_dome', pcbHex: '#1E3A8A', accentHex: '#F59E0B', metalHex: '#E2E8F0', partCount: 8, silhouetteTag: 'Wire Mesh' },
  mq135_gas: { archetype: 'mq135_mesh_tall', pcbHex: '#0369A1', accentHex: '#FBBF24', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Tall Mesh' },
  soil_moisture_cap: { archetype: 'soil_fork_probe', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Dual Prong' },
  water_level_sensor: { archetype: 'water_ladder_pcb', pcbHex: '#991B1B', accentHex: '#38BDF8', metalHex: '#F59E0B', partCount: 9, silhouetteTag: 'Trace Ladder' },

  // Motion, Range, Input & Positioning (11)
  mpu6050: { archetype: 'mpu6050_imu_axes', pcbHex: '#1D4ED8', accentHex: '#A78BFA', metalHex: '#E2E8F0', partCount: 9, silhouetteTag: '6-DOF Axes' },
  icm20948: { archetype: 'icm20948_compass_imu', pcbHex: '#1E293B', accentHex: '#8B5CF6', metalHex: '#F59E0B', partCount: 8, silhouetteTag: '9-DOF Ring' },
  bno055: { archetype: 'bno055_fusion_imu', pcbHex: '#4C1D95', accentHex: '#C4B5FD', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Euler Cube' },
  vl53l0x: { archetype: 'vl53l0x_tof_dual', pcbHex: '#312E81', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 7, silhouetteTag: 'ToF Laser' },
  vl53l1x: { archetype: 'vl53l1x_tof_hood', pcbHex: '#1E1B4B', accentHex: '#0EA5E9', metalHex: '#E2E8F0', partCount: 8, silhouetteTag: '4m Laser' },
  pir_hcsr501: { archetype: 'pir_fresnel_dome', pcbHex: '#15803D', accentHex: '#F8FAFC', metalHex: '#F59E0B', partCount: 8, silhouetteTag: 'Fresnel Dome' },
  ld2410_mmwave: { archetype: 'ld2410_radar_patch', pcbHex: '#0F172A', accentHex: '#10B981', metalHex: '#F59E0B', partCount: 9, silhouetteTag: '24GHz Array' },
  rotary_ec11: { archetype: 'ec11_rotary_shaft', pcbHex: '#334155', accentHex: '#8B5CF6', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'D-Shaft Enc' },
  cap_touch_pad: { archetype: 'cap_touch_spiral', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#F59E0B', partCount: 7, silhouetteTag: 'Spiral Pad' },
  hall_sensor: { archetype: 'hall_magnet_probe', pcbHex: '#1E293B', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'N/S Magnet' },
  gps_neo6m: { archetype: 'gps_patch_ceramic', pcbHex: '#14532D', accentHex: '#F5F5DC', metalHex: '#D97706', partCount: 7, silhouetteTag: 'Ceramic Patch' },

  // Optical, Power & Industrial (6)
  bh1750: { archetype: 'bh1750_lux_dome', pcbHex: '#1E40AF', accentHex: '#FBBF24', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Lux Window' },
  tcs34725: { archetype: 'tcs34725_rgb_sensor', pcbHex: '#581C87', accentHex: '#38BDF8', metalHex: '#F8FAFC', partCount: 8, silhouetteTag: 'RGB Filter' },
  ina219: { archetype: 'ina219_shunt_meter', pcbHex: '#1D4ED8', accentHex: '#F59E0B', metalHex: '#94A3B8', partCount: 8, silhouetteTag: 'R100 Shunt' },
  ina226: { archetype: 'ina226_shunt_wide', pcbHex: '#0F766E', accentHex: '#FBBF24', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: '36V Shunt' },
  ads1115: { archetype: 'ads1115_adc_4ch', pcbHex: '#6D28D9', accentHex: '#A78BFA', metalHex: '#F59E0B', partCount: 9, silhouetteTag: '4-Ch ADC' },
  hx711: { archetype: 'hx711_load_bridge', pcbHex: '#166534', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Bridge Bar' },

  // Displays & Indicators
  lcd1602_i2c: { archetype: 'lcd1602_bezel', pcbHex: '#166534', accentHex: '#A3E635', metalHex: '#334155', partCount: 6, silhouetteTag: '16×2 LCD' },
  seg7_display: { archetype: 'seg7_digit_block', pcbHex: '#0F172A', accentHex: '#FB7185', metalHex: '#64748B', partCount: 6, silhouetteTag: '7-Seg Tube' },
  led_bar: { archetype: 'led_bar_10seg', pcbHex: '#0F172A', accentHex: '#10B981', metalHex: '#475569', partCount: 11, silhouetteTag: '10-Seg Bar' },
  rgb_led: { archetype: 'rgb_led_diffused', pcbHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'RGB Bulb' },
  red_led: { archetype: 'single_led_5mm', pcbHex: '#1E293B', accentHex: '#F43F5E', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Red 5mm' },
  green_led: { archetype: 'single_led_5mm', pcbHex: '#1E293B', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Green 5mm' },
  blue_led: { archetype: 'single_led_5mm', pcbHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Blue 5mm' },
  st7789_240: { archetype: 'tft_panel_rect', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#64748B', partCount: 5, silhouetteTag: 'ST7789 TFT' },
  st7735_160: { archetype: 'tft_panel_rect', pcbHex: '#7F1D1D', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'ST7735 TFT' },
  st7789_320: { archetype: 'tft_panel_rect', pcbHex: '#1E3A8A', accentHex: '#0EA5E9', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'ST7789V TFT' },
  st7796_480: { archetype: 'tft_panel_rect', pcbHex: '#7F1D1D', accentHex: '#0284C7', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'ST7796 TFT' },
  ili9341_320: { archetype: 'tft_panel_rect', pcbHex: '#991B1B', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'ILI9341 TFT' },
  ili9488_480: { archetype: 'tft_panel_rect', pcbHex: '#7C2D12', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'ILI9488 TFT' },
  gc9a01_240: { archetype: 'tft_panel_round', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Round IPS' },
  sh8601_466: { archetype: 'tft_panel_round', pcbHex: '#1E1B4B', accentHex: '#A78BFA', metalHex: '#E2E8F0', partCount: 5, silhouetteTag: 'AMOLED Ø' },
  ssd1306_128: { archetype: 'oled_strip_glass', pcbHex: '#1E3A8A', accentHex: '#22D3EE', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'OLED 128×64' },
  ssd1306_32: { archetype: 'oled_strip_glass', pcbHex: '#0F172A', accentHex: '#67E8F9', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'OLED 128×32' },
  sh1106_128: { archetype: 'oled_strip_glass', pcbHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'SH1106 OLED' },
  ssd1351_128: { archetype: 'oled_strip_glass', pcbHex: '#0F172A', accentHex: '#A855F7', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Color OLED' },
  epd_213: { archetype: 'epaper_matte_frame', pcbHex: '#1E293B', accentHex: '#E2E8F0', metalHex: '#64748B', partCount: 5, silhouetteTag: 'e-Paper 2.1"' },
  epd_290: { archetype: 'epaper_matte_frame', pcbHex: '#334155', accentHex: '#F1F5F9', metalHex: '#64748B', partCount: 5, silhouetteTag: 'e-Paper 2.9"' },
  epd_420: { archetype: 'epaper_matte_frame', pcbHex: '#0F172A', accentHex: '#F8FAFC', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'e-Paper 4.2"' },
  ws2812b_strip: { archetype: 'ws2812b_pixel_grid', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 10, silhouetteTag: 'NeoPixel' },
  max7219_matrix: { archetype: 'max7219_dot_matrix', pcbHex: '#15803D', accentHex: '#FB7185', metalHex: '#334155', partCount: 10, silhouetteTag: '8×8 Matrix' },
  tm1637_seg: { archetype: 'tm1637_4digit_tube', pcbHex: '#1E3A8A', accentHex: '#F43F5E', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: '4-Digit LED' },
  touch_xpt2046: { archetype: 'touch_glass_pad', pcbHex: '#78350F', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'SPI Touch' },
  touch_ft6336: { archetype: 'touch_glass_pad', pcbHex: '#0F172A', accentHex: '#A78BFA', metalHex: '#F59E0B', partCount: 6, silhouetteTag: 'Cap Touch' },
  touch_cst816s: { archetype: 'touch_glass_pad', pcbHex: '#1E1B4B', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Round Touch' },
  touch_gt911: { archetype: 'touch_glass_pad', pcbHex: '#312E81', accentHex: '#C084FC', metalHex: '#F59E0B', partCount: 6, silhouetteTag: '5-Pt Touch' },

  // Actuators, Audio, ICs, Board & Network
  servo_sg90: { archetype: 'servo_sg90_horn', pcbHex: '#1D4ED8', accentHex: '#F8FAFC', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'SG90 Horn' },
  dc_motor: { archetype: 'dc_motor_can', pcbHex: '#334155', accentHex: '#F59E0B', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Brushed Can' },
  motor_driver_l293d: { archetype: 'dip16_hbridge_ic', pcbHex: '#0F172A', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 10, silhouetteTag: 'L293D DIP' },
  active_buzzer: { archetype: 'piezo_buzzer_drum', pcbHex: '#0F172A', accentHex: '#F59E0B', metalHex: '#FBBF24', partCount: 5, silhouetteTag: 'Active Piezo' },
  passive_buzzer: { archetype: 'piezo_buzzer_drum', pcbHex: '#1E293B', accentHex: '#FBBF24', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'PWM Piezo' },
  speaker: { archetype: 'dynamic_speaker_cone', pcbHex: '#0F172A', accentHex: '#8B5CF6', metalHex: '#94A3B8', partCount: 6, silhouetteTag: '8Ω Cone' },
  shift_74hc595: { archetype: 'dip16_shift_ic', pcbHex: '#0F172A', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 10, silhouetteTag: '74HC595 DIP' },
  camera_ov2640: { archetype: 'ov2640_cam_barrel', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 6, silhouetteTag: 'DVP Lens' },
  microsd_1gb: { archetype: 'microsd_slot_metal', pcbHex: '#064E3B', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'SDMMC Slot' },
  wifi_client: { archetype: 'radio_wifi_dipole', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Wi-Fi Dipole' },
  http_client: { archetype: 'radio_protocol_node', pcbHex: '#064E3B', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'HTTP Node' },
  ws_client: { archetype: 'radio_protocol_node', pcbHex: '#2E1065', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'WS Stream' },
  mqtt_client: { archetype: 'radio_protocol_node', pcbHex: '#451A03', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'MQTT Node' },
  ble_gatt: { archetype: 'radio_ble_beacon', pcbHex: '#172554', accentHex: '#60A5FA', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'BLE Beacon' },
  mesh_peer: { archetype: 'radio_mesh_ring', pcbHex: '#064E3B', accentHex: '#2DD4BF', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Mesh Ring' },
};

const FALLBACK_BY_KIND: Record<CqnlHardwareKind, Omit<SensorModelSpec, 'partId'>> = {
  sensor: { archetype: 'bme280_baro_can', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Sensor' },
  display: { archetype: 'tft_panel_rect', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'Display' },
  actuator: { archetype: 'servo_sg90_horn', pcbHex: '#1E293B', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Actuator' },
  audio: { archetype: 'piezo_buzzer_drum', pcbHex: '#0F172A', accentHex: '#FBBF24', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Audio' },
  ic: { archetype: 'dip16_shift_ic', pcbHex: '#0F172A', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'IC Chip' },
  board: { archetype: 'microsd_slot_metal', pcbHex: '#1E293B', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Board' },
  network: { archetype: 'radio_wifi_dipole', pcbHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Radio' },
};

export function getSensorModelSpec(partId: string): SensorModelSpec | null {
  const exact = PART_ARCHETYPE_MAP[partId];
  if (exact) return { partId, ...exact };
  const binding = getNativeBindingForPart(partId);
  if (!binding) return null;
  return { partId, ...FALLBACK_BY_KIND[binding.hwKind] };
}

export function getAllMappedSensorPartIds(): string[] {
  return Object.keys(PART_ARCHETYPE_MAP);
}

// Shared primitive geometry cache (never disposed by worldGroup clears; cleaned on unmount)
const sGeoCache = new Map<string, THREE.BufferGeometry>();

function sGeo<T extends THREE.BufferGeometry>(key: string, fn: () => T): T {
  const hit = sGeoCache.get(key);
  if (hit) return hit as T;
  const g = fn();
  sGeoCache.set(key, g);
  return g;
}

export function disposeSensorModelGeoCache(): void {
  sGeoCache.forEach((g) => g.dispose());
  sGeoCache.clear();
}

export function buildUniqueSensorBlockGroup(
  partId: string,
  meta: HolonBlockMeta | undefined,
  faceTexture: THREE.CanvasTexture | null,
  opts: {
    selected?: boolean;
    dimmed?: boolean;
    isDark?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
    pickUserData: Record<string, unknown>;
  }
): THREE.Group | null {
  const spec = getSensorModelSpec(partId);
  if (!spec) return null;

  const {
    selected = false,
    dimmed = false,
    castShadow = false,
    receiveShadow = false,
    pickUserData,
  } = opts;

  const grp = new THREE.Group();
  grp.userData = { sensorPartId: partId, sensorArchetype: spec.archetype, ...pickUserData };

  const opacity = dimmed ? 0.28 : 1;
  const accentColor = new THREE.Color(meta?.selfState?.accentHex || spec.accentHex);

  const pcbMat = new THREE.MeshStandardMaterial({
    color: spec.pcbHex,
    roughness: 0.62,
    metalness: 0.18,
    emissive: selected ? accentColor : new THREE.Color('#000000'),
    emissiveIntensity: selected ? 0.24 : 0,
    transparent: dimmed,
    opacity,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: spec.metalHex,
    roughness: 0.22,
    metalness: 0.88,
    transparent: dimmed,
    opacity,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.28,
    metalness: 0.42,
    emissive: accentColor,
    emissiveIntensity: dimmed ? 0.05 : selected ? 0.65 : 0.24,
    transparent: dimmed,
    opacity,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    roughness: 0.54,
    metalness: 0.22,
    transparent: dimmed,
    opacity,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    roughness: 0.24,
    metalness: 0.92,
    transparent: dimmed,
    opacity,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: dimmed ? 0.18 : 0.68,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  });

  const faceMat = faceTexture
    ? new THREE.MeshStandardMaterial({
        map: faceTexture,
        roughness: 0.34,
        metalness: 0.12,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: faceTexture,
        emissiveIntensity: dimmed ? 0.05 : 0.2,
        transparent: dimmed,
        opacity,
      })
    : darkMat;

  const ownedSet = new Set<THREE.Material>();
  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0]
  ) => {
    const ownsMat = !ownedSet.has(mat);
    ownedSet.add(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.userData = { ownsGeo: false, ownsMat };
    grp.add(m);
    return m;
  };

  // Standard reusable geometries (all strictly inside [-0.47, 0.47]^3)
  const pcbFlat = sGeo('s_pcb_flat', () => new THREE.BoxGeometry(0.86, 0.12, 0.78));
  const pinPost = sGeo('s_pin', () => new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8));
  const miniChip = sGeo('s_ic_mini', () => new THREE.BoxGeometry(0.24, 0.08, 0.24));
  const faceMini = sGeo('s_face_mini', () => new THREE.PlaneGeometry(0.68, 0.28));
  const faceSq = sGeo('s_face_sq', () => new THREE.PlaneGeometry(0.64, 0.64));

  const addHeaderPins = (count: number, z = -0.30, y = -0.38) => {
    const startX = -((count - 1) * 0.11) / 2;
    for (let i = 0; i < count; i += 1) {
      addPart(pinPost, goldMat, [startX + i * 0.11, y, z]);
    }
  };

  const addFrontBadgeStrip = (y = -0.26, z = 0.405) => {
    if (faceTexture) {
      addPart(faceMini, faceMat, [0, y, z]);
    }
  };

  switch (spec.archetype) {
    case 'hcsr04_twin_sonar': {
      addPart(sGeo('hc_pcb', () => new THREE.BoxGeometry(0.88, 0.48, 0.12)), pcbMat, [0, -0.06, -0.14]);
      const barrel = sGeo('hc_can', () => new THREE.CylinderGeometry(0.18, 0.18, 0.30, 20));
      const mesh = sGeo('hc_mesh', () => new THREE.CylinderGeometry(0.145, 0.145, 0.04, 16));
      addPart(barrel, metalMat, [-0.23, -0.02, 0.05], [Math.PI / 2, 0, 0]);
      addPart(barrel, metalMat, [0.23, -0.02, 0.05], [Math.PI / 2, 0, 0]);
      addPart(mesh, darkMat, [-0.23, -0.02, 0.20], [Math.PI / 2, 0, 0]);
      addPart(mesh, darkMat, [0.23, -0.02, 0.20], [Math.PI / 2, 0, 0]);
      addPart(sGeo('hc_xtal', () => new THREE.BoxGeometry(0.20, 0.08, 0.08)), metalMat, [0, 0.14, -0.05]);
      addHeaderPins(4, -0.14, -0.36);
      addPart(sGeo('hc_wave', () => new THREE.TorusGeometry(0.11, 0.016, 8, 18)), accentMat, [0.23, -0.02, 0.26]);
      break;
    }

    case 'ntc_bead_probe': {
      addPart(pcbFlat, pcbMat, [0, -0.32, 0]);
      const lead = sGeo('ntc_lead', () => new THREE.CylinderGeometry(0.025, 0.025, 0.44, 8));
      addPart(lead, goldMat, [-0.08, -0.08, 0]);
      addPart(lead, goldMat, [0.08, -0.08, 0]);
      addPart(sGeo('ntc_sleeve', () => new THREE.CylinderGeometry(0.06, 0.06, 0.24, 12)), darkMat, [0, 0.04, 0]);
      addPart(sGeo('ntc_bead', () => new THREE.SphereGeometry(0.16, 16, 14)), accentMat, [0, 0.26, 0]);
      addPart(sGeo('ntc_collar', () => new THREE.TorusGeometry(0.10, 0.024, 8, 16)), metalMat, [0, 0.14, 0], [Math.PI / 2, 0, 0]);
      addFrontBadgeStrip(-0.30, 0.40);
      break;
    }

    case 'ldr_cds_cell': {
      addPart(pcbFlat, pcbMat, [0, -0.32, 0]);
      addPart(sGeo('ldr_stem', () => new THREE.CylinderGeometry(0.08, 0.10, 0.26, 12)), metalMat, [0, -0.12, 0]);
      addPart(sGeo('ldr_disc', () => new THREE.CylinderGeometry(0.30, 0.30, 0.12, 22)), accentMat, [0, 0.08, 0], [0.45, 0, 0]);
      addPart(sGeo('ldr_zig', () => new THREE.TorusGeometry(0.19, 0.022, 8, 18)), darkMat, [0, 0.14, 0.04], [Math.PI / 2 + 0.45, 0, 0]);
      addPart(sGeo('ldr_cap', () => new THREE.SphereGeometry(0.28, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), glassMat, [0, 0.12, 0.02], [0.45, 0, 0]);
      addHeaderPins(3, -0.28, -0.38);
      break;
    }

    case 'joystick_gimbal': {
      addPart(pcbFlat, pcbMat, [0, -0.34, 0]);
      addPart(sGeo('joy_box', () => new THREE.BoxGeometry(0.56, 0.26, 0.56)), metalMat, [0, -0.15, 0]);
      addPart(sGeo('joy_boot', () => new THREE.SphereGeometry(0.22, 16, 12)), darkMat, [0, 0.02, 0]);
      addPart(sGeo('joy_shaft', () => new THREE.CylinderGeometry(0.06, 0.07, 0.24, 12)), metalMat, [0, 0.18, 0]);
      addPart(sGeo('joy_cap', () => new THREE.CylinderGeometry(0.24, 0.18, 0.12, 20)), accentMat, [0, 0.34, 0]);
      addPart(sGeo('joy_pot', () => new THREE.BoxGeometry(0.14, 0.18, 0.24)), darkMat, [0.34, -0.15, 0]);
      addHeaderPins(5, -0.30, -0.39);
      break;
    }

    case 'pot_trim_knob': {
      addPart(sGeo('pot_body', () => new THREE.CylinderGeometry(0.32, 0.34, 0.24, 20)), pcbMat, [0, -0.22, 0]);
      addPart(sGeo('pot_nut', () => new THREE.CylinderGeometry(0.18, 0.18, 0.08, 6)), metalMat, [0, -0.06, 0]);
      addPart(sGeo('pot_knob', () => new THREE.CylinderGeometry(0.22, 0.26, 0.34, 18)), darkMat, [0, 0.14, 0]);
      addPart(sGeo('pot_cap', () => new THREE.CylinderGeometry(0.20, 0.20, 0.06, 18)), accentMat, [0, 0.32, 0]);
      addPart(sGeo('pot_tick', () => new THREE.BoxGeometry(0.04, 0.08, 0.18)), metalMat, [0, 0.33, 0.10]);
      addHeaderPins(3, 0.30, -0.36);
      break;
    }

    case 'tactile_push_btn': {
      addPart(pcbFlat, pcbMat, [0, -0.34, 0]);
      addPart(sGeo('btn_base', () => new THREE.BoxGeometry(0.56, 0.24, 0.56)), darkMat, [0, -0.16, 0]);
      addPart(sGeo('btn_bezel', () => new THREE.CylinderGeometry(0.26, 0.28, 0.08, 20)), metalMat, [0, -0.02, 0]);
      addPart(sGeo('btn_cap', () => new THREE.CylinderGeometry(0.21, 0.22, 0.24, 20)), accentMat, [0, 0.14, 0]);
      addPart(sGeo('btn_leg', () => new THREE.BoxGeometry(0.08, 0.22, 0.06)), metalMat, [-0.28, -0.22, 0.28]);
      addPart(sGeo('btn_leg', () => new THREE.BoxGeometry(0.08, 0.22, 0.06)), metalMat, [0.28, -0.22, 0.28]);
      addFrontBadgeStrip(-0.31, 0.40);
      break;
    }

    case 'dht11_louver':
    case 'dht22_louver_wide': {
      const isWide = spec.archetype === 'dht22_louver_wide';
      addPart(sGeo('dht_tab', () => new THREE.BoxGeometry(0.84, 0.08, 0.72)), pcbMat, [0, -0.36, 0]);
      addPart(
        sGeo(isWide ? 'dht22_box' : 'dht11_box', () => new THREE.BoxGeometry(isWide ? 0.68 : 0.58, 0.64, isWide ? 0.36 : 0.32)),
        pcbMat,
        [0, 0.00, 0.02]
      );
      const slot = sGeo('dht_slot', () => new THREE.BoxGeometry(isWide ? 0.50 : 0.42, 0.06, 0.04));
      for (let i = 0; i < 4; i += 1) {
        addPart(slot, darkMat, [0, -0.14 + i * 0.11, isWide ? 0.20 : 0.18]);
      }
      addPart(sGeo('dht_accent', () => new THREE.BoxGeometry(0.18, 0.10, 0.05)), accentMat, [0, 0.22, isWide ? 0.20 : 0.18]);
      addHeaderPins(4, 0.02, -0.40);
      break;
    }

    case 'bme280_baro_can':
    case 'bmp280_rect_can': {
      const isRoundVent = spec.archetype === 'bme280_baro_can';
      addPart(sGeo('bme_pcb', () => new THREE.BoxGeometry(0.76, 0.12, 0.64)), pcbMat, [0, -0.22, 0]);
      addPart(
        sGeo(isRoundVent ? 'bme_can' : 'bmp_can', () => new THREE.BoxGeometry(isRoundVent ? 0.28 : 0.32, 0.14, 0.28)),
        metalMat,
        [0, -0.10, 0.04]
      );
      addPart(sGeo('bme_hole', () => new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14)), darkMat, [0, -0.02, 0.04]);
      addPart(sGeo('bme_led', () => new THREE.BoxGeometry(0.09, 0.06, 0.06)), accentMat, [-0.26, -0.14, 0.18]);
      addPart(sGeo('bme_cap', () => new THREE.BoxGeometry(0.14, 0.07, 0.08)), goldMat, [0.24, -0.14, 0.12]);
      addHeaderPins(4, -0.22, -0.34);
      addFrontBadgeStrip(-0.24, 0.34);
      break;
    }

    case 'sht31_ptfe_cap':
    case 'sht40_micro_win': {
      const isPtfe = spec.archetype === 'sht31_ptfe_cap';
      addPart(pcbFlat, pcbMat, [0, -0.26, 0]);
      addPart(sGeo('sht_ic', () => new THREE.BoxGeometry(isPtfe ? 0.32 : 0.22, 0.16, isPtfe ? 0.32 : 0.22)), isPtfe ? metalMat : goldMat, [0, -0.12, 0]);
      addPart(sGeo('sht_win', () => new THREE.CylinderGeometry(0.10, 0.10, 0.06, 16)), accentMat, [0, -0.02, 0]);
      addPart(sGeo('sht_rim', () => new THREE.TorusGeometry(0.14, 0.022, 8, 18)), metalMat, [0, -0.02, 0], [Math.PI / 2, 0, 0]);
      addHeaderPins(4, -0.28, -0.36);
      addFrontBadgeStrip(-0.26, 0.40);
      break;
    }

    case 'ds18b20_steel_probe': {
      addPart(sGeo('ds_base', () => new THREE.BoxGeometry(0.72, 0.16, 0.56)), darkMat, [0, -0.32, 0]);
      addPart(sGeo('ds_collar', () => new THREE.CylinderGeometry(0.14, 0.16, 0.18, 14)), accentMat, [0, -0.16, 0]);
      addPart(sGeo('ds_tube', () => new THREE.CylinderGeometry(0.11, 0.11, 0.52, 18)), metalMat, [0, 0.14, 0]);
      addPart(sGeo('ds_tip', () => new THREE.SphereGeometry(0.11, 16, 12)), metalMat, [0, 0.40, 0]);
      addPart(sGeo('ds_ring', () => new THREE.TorusGeometry(0.13, 0.022, 8, 16)), accentMat, [0, 0.06, 0], [Math.PI / 2, 0, 0]);
      addFrontBadgeStrip(-0.30, 0.30);
      break;
    }

    case 'sgp30_mox_can':
    case 'ens160_dual_gas':
    case 'ccs811_slot_lid': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('gas_pkg', () => new THREE.BoxGeometry(0.42, 0.22, 0.42)), darkMat, [0, -0.11, 0]);
      addPart(sGeo('gas_rim', () => new THREE.BoxGeometry(0.44, 0.06, 0.44)), metalMat, [0, 0.01, 0]);
      if (spec.archetype === 'ens160_dual_gas') {
        addPart(sGeo('ens_a', () => new THREE.CylinderGeometry(0.08, 0.08, 0.05, 14)), accentMat, [-0.10, 0.05, 0]);
        addPart(sGeo('ens_b', () => new THREE.CylinderGeometry(0.08, 0.08, 0.05, 14)), goldMat, [0.10, 0.05, 0]);
      } else if (spec.archetype === 'ccs811_slot_lid') {
        addPart(sGeo('ccs_slot', () => new THREE.BoxGeometry(0.28, 0.06, 0.08)), accentMat, [0, 0.05, 0]);
      } else {
        addPart(sGeo('sgp_mesh', () => new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16)), goldMat, [0, 0.05, 0]);
      }
      addHeaderPins(4, -0.28, -0.37);
      addFrontBadgeStrip(-0.28, 0.40);
      break;
    }

    case 'mq2_mesh_dome':
    case 'mq135_mesh_tall': {
      const tall = spec.archetype === 'mq135_mesh_tall';
      addPart(pcbFlat, pcbMat, [0, -0.34, 0]);
      addPart(sGeo('mq_collar', () => new THREE.CylinderGeometry(0.26, 0.28, 0.12, 20)), accentMat, [0, -0.22, 0.02]);
      addPart(
        sGeo(tall ? 'mq135_cyl' : 'mq2_cyl', () => new THREE.CylinderGeometry(0.23, 0.23, tall ? 0.36 : 0.28, 18)),
        metalMat,
        [0, tall ? 0.02 : -0.02, 0.02]
      );
      addPart(
        sGeo('mq_top', () => new THREE.SphereGeometry(0.23, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)),
        metalMat,
        [0, tall ? 0.20 : 0.12, 0.02]
      );
      addPart(sGeo('mq_band', () => new THREE.TorusGeometry(0.235, 0.02, 8, 18)), darkMat, [0, 0.05, 0.02], [Math.PI / 2, 0, 0]);
      addPart(sGeo('mq_trim', () => new THREE.BoxGeometry(0.16, 0.14, 0.16)), goldMat, [-0.29, -0.21, -0.20]);
      addHeaderPins(4, -0.30, -0.40);
      break;
    }

    case 'soil_fork_probe': {
      addPart(sGeo('soil_head', () => new THREE.BoxGeometry(0.56, 0.24, 0.16)), pcbMat, [0, 0.26, 0]);
      const prong = sGeo('soil_prong', () => new THREE.BoxGeometry(0.16, 0.62, 0.06));
      addPart(prong, metalMat, [-0.15, -0.14, 0]);
      addPart(prong, metalMat, [0.15, -0.14, 0]);
      addPart(sGeo('soil_tip_l', () => new THREE.ConeGeometry(0.10, 0.16, 4)), accentMat, [-0.15, -0.44, 0], [Math.PI, Math.PI / 4, 0]);
      addPart(sGeo('soil_tip_r', () => new THREE.ConeGeometry(0.10, 0.16, 4)), accentMat, [0.15, -0.44, 0], [Math.PI, Math.PI / 4, 0]);
      addPart(miniChip, darkMat, [0, 0.26, 0.08]);
      addPart(sGeo('soil_led', () => new THREE.BoxGeometry(0.10, 0.08, 0.05)), accentMat, [0.18, 0.26, 0.10]);
      break;
    }

    case 'water_ladder_pcb': {
      addPart(sGeo('wl_pcb', () => new THREE.BoxGeometry(0.62, 0.80, 0.08)), pcbMat, [0, -0.02, 0]);
      const rung = sGeo('wl_rung', () => new THREE.BoxGeometry(0.46, 0.032, 0.03));
      for (let i = 0; i < 6; i += 1) {
        addPart(rung, i < 3 ? accentMat : goldMat, [0, -0.32 + i * 0.11, 0.05]);
      }
      addPart(sGeo('wl_head', () => new THREE.BoxGeometry(0.56, 0.16, 0.12)), darkMat, [0, 0.34, 0.04]);
      addHeaderPins(3, 0, -0.42);
      break;
    }

    case 'mpu6050_imu_axes':
    case 'icm20948_compass_imu':
    case 'bno055_fusion_imu': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(miniChip, darkMat, [0, -0.18, 0]);
      // Distinct 3-axis / compass silhouette
      const axis = sGeo('imu_ax', () => new THREE.CylinderGeometry(0.024, 0.024, 0.44, 8));
      addPart(axis, new THREE.MeshStandardMaterial({ color: '#F43F5E', roughness: 0.3, metalness: 0.3 }), [0.18, -0.06, 0], [0, 0, Math.PI / 2]);
      addPart(axis, new THREE.MeshStandardMaterial({ color: '#10B981', roughness: 0.3, metalness: 0.3 }), [0, 0.12, 0]);
      addPart(axis, new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.3, metalness: 0.3 }), [0, -0.06, 0.18], [Math.PI / 2, 0, 0]);
      if (spec.archetype !== 'mpu6050_imu_axes') {
        addPart(sGeo('imu_ring', () => new THREE.TorusGeometry(0.28, 0.028, 8, 22)), goldMat, [0, -0.08, 0], [Math.PI / 2, 0, 0]);
      }
      if (spec.archetype === 'bno055_fusion_imu') {
        addPart(sGeo('bno_cube', () => new THREE.OctahedronGeometry(0.11, 0)), accentMat, [0, 0.30, 0]);
      }
      addHeaderPins(4, -0.28, -0.37);
      break;
    }

    case 'vl53l0x_tof_dual':
    case 'vl53l1x_tof_hood': {
      const longRange = spec.archetype === 'vl53l1x_tof_hood';
      addPart(sGeo('tof_pcb', () => new THREE.BoxGeometry(0.84, 0.48, 0.10)), pcbMat, [0, -0.08, -0.10]);
      addPart(sGeo('tof_pkg', () => new THREE.BoxGeometry(0.56, 0.30, longRange ? 0.24 : 0.16)), darkMat, [0, -0.06, 0.02]);
      const lens = sGeo('tof_lens', () => new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16));
      addPart(lens, glassMat, [-0.14, -0.06, longRange ? 0.16 : 0.12], [Math.PI / 2, 0, 0]);
      addPart(lens, accentMat, [0.14, -0.06, longRange ? 0.16 : 0.12], [Math.PI / 2, 0, 0]);
      addPart(sGeo('tof_beam', () => new THREE.CylinderGeometry(0.02, 0.06, 0.24, 10)), accentMat, [0.14, -0.06, longRange ? 0.30 : 0.24], [Math.PI / 2, 0, 0]);
      addHeaderPins(4, -0.10, -0.36);
      break;
    }

    case 'pir_fresnel_dome': {
      addPart(sGeo('pir_pcb', () => new THREE.BoxGeometry(0.86, 0.14, 0.86)), pcbMat, [0, -0.22, 0]);
      addPart(sGeo('pir_dome', () => new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.45, metalness: 0.02, transparent: true, opacity: dimmed ? 0.3 : 0.92 }), [0, -0.15, 0]);
      addPart(sGeo('pir_facet', () => new THREE.TorusGeometry(0.28, 0.022, 6, 12)), accentMat, [0, 0.04, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('pir_pot', () => new THREE.BoxGeometry(0.12, 0.10, 0.12)), goldMat, [-0.26, -0.33, 0.26]);
      addPart(sGeo('pir_pot', () => new THREE.BoxGeometry(0.12, 0.10, 0.12)), goldMat, [0.26, -0.33, 0.26]);
      addHeaderPins(3, -0.30, -0.34);
      break;
    }

    case 'ld2410_radar_patch': {
      addPart(sGeo('ld_pcb', () => new THREE.BoxGeometry(0.82, 0.62, 0.10)), pcbMat, [0, -0.06, -0.10]);
      const patch = sGeo('ld_patch', () => new THREE.BoxGeometry(0.16, 0.16, 0.04));
      for (let gx = -1; gx <= 1; gx += 1) {
        addPart(patch, goldMat, [gx * 0.22, 0.08, -0.03]);
        addPart(patch, goldMat, [gx * 0.22, -0.16, -0.03]);
      }
      addPart(sGeo('ld_arc1', () => new THREE.TorusGeometry(0.20, 0.018, 8, 18, Math.PI)), accentMat, [0, -0.04, 0.12], [0, 0, 0]);
      addPart(sGeo('ld_arc2', () => new THREE.TorusGeometry(0.32, 0.014, 8, 18, Math.PI)), glassMat, [0, -0.04, 0.22], [0, 0, 0]);
      addHeaderPins(5, -0.10, -0.39);
      break;
    }

    case 'ec11_rotary_shaft': {
      addPart(sGeo('ec_base', () => new THREE.BoxGeometry(0.62, 0.26, 0.62)), metalMat, [0, -0.26, 0]);
      addPart(sGeo('ec_bush', () => new THREE.CylinderGeometry(0.16, 0.18, 0.16, 12)), metalMat, [0, -0.06, 0]);
      addPart(sGeo('ec_shaft', () => new THREE.CylinderGeometry(0.11, 0.11, 0.34, 16)), accentMat, [0, 0.18, 0]);
      addPart(sGeo('ec_knob', () => new THREE.CylinderGeometry(0.26, 0.28, 0.20, 16)), darkMat, [0, 0.26, 0]);
      addPart(sGeo('ec_mark', () => new THREE.BoxGeometry(0.05, 0.06, 0.18)), accentMat, [0, 0.37, 0.08]);
      addHeaderPins(5, -0.34, -0.36);
      break;
    }

    case 'cap_touch_spiral': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('ct_ring1', () => new THREE.TorusGeometry(0.28, 0.032, 8, 24)), goldMat, [0, -0.18, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('ct_ring2', () => new THREE.TorusGeometry(0.16, 0.03, 8, 20)), goldMat, [0, -0.18, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('ct_core', () => new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14)), accentMat, [0, -0.18, 0]);
      addPart(sGeo('ct_led', () => new THREE.SphereGeometry(0.06, 12, 10)), accentMat, [0.30, -0.18, 0.26]);
      addHeaderPins(3, -0.30, -0.37);
      break;
    }

    case 'hall_magnet_probe': {
      addPart(pcbFlat, pcbMat, [0, -0.32, 0]);
      addPart(sGeo('hl_to92', () => new THREE.BoxGeometry(0.28, 0.28, 0.16)), darkMat, [0, -0.06, -0.12]);
      // Iconic N / S dipole magnet bar hovering beside Hall chip
      addPart(sGeo('hl_mag_n', () => new THREE.BoxGeometry(0.26, 0.18, 0.18)), new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.36, metalness: 0.2 }), [-0.14, 0.20, 0.10]);
      addPart(sGeo('hl_mag_s', () => new THREE.BoxGeometry(0.26, 0.18, 0.18)), new THREE.MeshStandardMaterial({ color: '#3B82F6', roughness: 0.36, metalness: 0.2 }), [0.14, 0.20, 0.10]);
      addPart(sGeo('hl_led', () => new THREE.BoxGeometry(0.08, 0.06, 0.06)), accentMat, [0.28, -0.22, 0.20]);
      addHeaderPins(3, -0.28, -0.38);
      break;
    }

    case 'gps_patch_ceramic': {
      addPart(sGeo('gps_pcb', () => new THREE.BoxGeometry(0.84, 0.12, 0.84)), pcbMat, [0, -0.28, 0]);
      addPart(sGeo('gps_cer', () => new THREE.BoxGeometry(0.62, 0.22, 0.62)), new THREE.MeshStandardMaterial({ color: '#E7E5C8', roughness: 0.65, metalness: 0.05 }), [0, -0.10, 0]);
      addPart(sGeo('gps_feed', () => new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14)), goldMat, [0, 0.02, 0]);
      addPart(sGeo('gps_can', () => new THREE.BoxGeometry(0.38, 0.10, 0.38)), metalMat, [0, -0.36, 0]);
      addPart(sGeo('gps_led', () => new THREE.SphereGeometry(0.055, 10, 8)), new THREE.MeshStandardMaterial({ color: '#10B981', emissive: '#10B981', emissiveIntensity: 0.8 }), [0.30, -0.18, 0.30]);
      addHeaderPins(4, -0.34, -0.36);
      break;
    }

    case 'bh1750_lux_dome': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('bh_base', () => new THREE.BoxGeometry(0.44, 0.10, 0.44)), darkMat, [0, -0.16, 0]);
      addPart(sGeo('bh_dome', () => new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glassMat, [0, -0.11, 0]);
      addPart(sGeo('bh_core', () => new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16)), accentMat, [0, -0.10, 0]);
      addHeaderPins(5, -0.30, -0.37);
      addFrontBadgeStrip(-0.28, 0.40);
      break;
    }

    case 'tcs34725_rgb_sensor': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(miniChip, darkMat, [0, -0.16, 0]);
      // R, G, B micro filter dots + white illumination LED
      addPart(sGeo('rgb_r', () => new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12)), new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: '#EF4444', emissiveIntensity: 0.45 }), [-0.14, -0.10, 0.08]);
      addPart(sGeo('rgb_g', () => new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12)), new THREE.MeshStandardMaterial({ color: '#22C55E', emissive: '#22C55E', emissiveIntensity: 0.45 }), [0, -0.10, -0.06]);
      addPart(sGeo('rgb_b', () => new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12)), new THREE.MeshStandardMaterial({ color: '#3B82F6', emissive: '#3B82F6', emissiveIntensity: 0.45 }), [0.14, -0.10, 0.08]);
      addPart(sGeo('tcs_led', () => new THREE.BoxGeometry(0.10, 0.08, 0.10)), new THREE.MeshStandardMaterial({ color: '#FFFFFF', emissive: '#FDE68A', emissiveIntensity: 0.7 }), [0.28, -0.16, -0.18]);
      addHeaderPins(5, -0.30, -0.37);
      break;
    }

    case 'ina219_shunt_meter':
    case 'ina226_shunt_wide': {
      const wide = spec.archetype === 'ina226_shunt_wide';
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('ina_shunt', () => new THREE.BoxGeometry(wide ? 0.46 : 0.34, 0.12, 0.22)), darkMat, [0, -0.16, 0.04]);
      addPart(sGeo('ina_end', () => new THREE.BoxGeometry(0.07, 0.13, 0.23)), metalMat, [wide ? -0.20 : -0.14, -0.16, 0.04]);
      addPart(sGeo('ina_end', () => new THREE.BoxGeometry(0.07, 0.13, 0.23)), metalMat, [wide ? 0.20 : 0.14, -0.16, 0.04]);
      addPart(sGeo('ina_term', () => new THREE.BoxGeometry(0.46, 0.24, 0.24)), new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.5, metalness: 0.1 }), [0, -0.10, -0.22]);
      addPart(sGeo('ina_scr', () => new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10)), goldMat, [-0.11, 0.03, -0.22]);
      addPart(sGeo('ina_scr', () => new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10)), goldMat, [0.11, 0.03, -0.22]);
      addFrontBadgeStrip(-0.28, 0.40);
      break;
    }

    case 'ads1115_adc_4ch': {
      addPart(pcbFlat, pcbMat, [0, -0.26, 0]);
      addPart(sGeo('ads_ic', () => new THREE.BoxGeometry(0.32, 0.12, 0.26)), darkMat, [0, -0.14, 0]);
      addHeaderPins(4, 0.28, -0.18);
      addHeaderPins(4, -0.28, -0.18);
      addPart(sGeo('ads_led', () => new THREE.BoxGeometry(0.09, 0.07, 0.07)), accentMat, [0.30, -0.16, 0]);
      break;
    }

    case 'hx711_load_bridge': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('hx_bar', () => new THREE.BoxGeometry(0.84, 0.20, 0.22)), metalMat, [0, 0.12, 0]);
      addPart(sGeo('hx_hole', () => new THREE.CylinderGeometry(0.055, 0.055, 0.24, 12)), darkMat, [-0.18, 0.12, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('hx_hole', () => new THREE.CylinderGeometry(0.055, 0.055, 0.24, 12)), darkMat, [0.18, 0.12, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('hx_ic', () => new THREE.BoxGeometry(0.38, 0.10, 0.22)), darkMat, [0, -0.16, 0]);
      addPart(sGeo('hx_pad', () => new THREE.BoxGeometry(0.22, 0.05, 0.18)), accentMat, [0, 0.23, 0]);
      addHeaderPins(4, -0.28, -0.37);
      break;
    }

    case 'lcd1602_bezel': {
      addPart(sGeo('lcd_pcb', () => new THREE.BoxGeometry(0.92, 0.56, 0.14)), pcbMat, [0, -0.02, -0.06]);
      addPart(sGeo('lcd_bez', () => new THREE.BoxGeometry(0.86, 0.44, 0.14)), darkMat, [0, -0.02, 0.05]);
      addPart(sGeo('lcd_scr', () => new THREE.BoxGeometry(0.74, 0.30, 0.04)), accentMat, [0, -0.02, 0.12]);
      if (faceTexture) {
        addPart(sGeo('lcd_face', () => new THREE.PlaneGeometry(0.70, 0.26)), faceMat, [0, -0.02, 0.145]);
      }
      addHeaderPins(4, -0.06, -0.34);
      break;
    }

    case 'seg7_digit_block':
    case 'tm1637_4digit_tube': {
      const is4 = spec.archetype === 'tm1637_4digit_tube';
      addPart(sGeo('s7_body', () => new THREE.BoxGeometry(is4 ? 0.88 : 0.64, is4 ? 0.46 : 0.72, 0.24)), darkMat, [0, 0, 0]);
      addPart(sGeo('s7_trim', () => new THREE.BoxGeometry(is4 ? 0.90 : 0.66, is4 ? 0.48 : 0.74, 0.06)), pcbMat, [0, 0, -0.11]);
      if (is4) {
        for (let i = 0; i < 4; i += 1) {
          addPart(sGeo('s7_d', () => new THREE.BoxGeometry(0.14, 0.28, 0.04)), accentMat, [-0.27 + i * 0.18, 0, 0.13]);
        }
      } else {
        addPart(sGeo('s7_a', () => new THREE.BoxGeometry(0.32, 0.06, 0.04)), accentMat, [0, 0.24, 0.13]);
        addPart(sGeo('s7_g', () => new THREE.BoxGeometry(0.32, 0.06, 0.04)), accentMat, [0, 0, 0.13]);
        addPart(sGeo('s7_d', () => new THREE.BoxGeometry(0.32, 0.06, 0.04)), accentMat, [0, -0.24, 0.13]);
      }
      addHeaderPins(4, -0.10, -0.36);
      break;
    }

    case 'led_bar_10seg': {
      addPart(sGeo('bar_body', () => new THREE.BoxGeometry(0.90, 0.36, 0.30)), darkMat, [0, -0.14, 0]);
      const seg = sGeo('bar_seg', () => new THREE.BoxGeometry(0.056, 0.22, 0.06));
      for (let i = 0; i < 10; i += 1) {
        const col = i < 6 ? '#10B981' : i < 8 ? '#F59E0B' : '#F43F5E';
        addPart(seg, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55 }), [-0.36 + i * 0.08, -0.10, 0.16]);
      }
      break;
    }

    case 'rgb_led_diffused':
    case 'single_led_5mm': {
      addPart(sGeo('led_base', () => new THREE.CylinderGeometry(0.28, 0.32, 0.16, 18)), pcbMat, [0, -0.28, 0]);
      addPart(sGeo('led_lip', () => new THREE.CylinderGeometry(0.20, 0.22, 0.06, 18)), accentMat, [0, -0.16, 0]);
      addPart(sGeo('led_cyl', () => new THREE.CylinderGeometry(0.18, 0.18, 0.28, 20)), glassMat, [0, 0.01, 0]);
      addPart(sGeo('led_dome', () => new THREE.SphereGeometry(0.18, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glassMat, [0, 0.15, 0]);
      addPart(sGeo('led_die', () => new THREE.SphereGeometry(0.08, 12, 10)), accentMat, [0, 0.02, 0]);
      if (spec.archetype === 'rgb_led_diffused') {
        addHeaderPins(4, 0, -0.40);
      } else {
        addHeaderPins(2, 0, -0.40);
      }
      break;
    }

    case 'tft_panel_rect':
    case 'oled_strip_glass':
    case 'epaper_matte_frame': {
      const isOled = spec.archetype === 'oled_strip_glass';
      const isEpd = spec.archetype === 'epaper_matte_frame';
      const h = isOled ? 0.52 : 0.78;
      addPart(sGeo(isOled ? 'oled_pcb' : 'tft_pcb', () => new THREE.BoxGeometry(0.88, h, 0.10)), pcbMat, [0, -0.02, -0.08]);
      addPart(sGeo(isOled ? 'oled_bez' : 'tft_bez', () => new THREE.BoxGeometry(0.82, h - 0.08, 0.08)), isEpd ? new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.9, metalness: 0 }) : darkMat, [0, -0.02, 0.0]);
      if (faceTexture) {
        addPart(isOled ? faceMini : faceSq, faceMat, [0, -0.02, 0.048]);
      } else {
        addPart(isOled ? faceMini : faceSq, accentMat, [0, -0.02, 0.048]);
      }
      addHeaderPins(5, -0.08, -0.40);
      break;
    }

    case 'tft_panel_round': {
      addPart(sGeo('rnd_pcb', () => new THREE.CylinderGeometry(0.44, 0.44, 0.10, 28)), pcbMat, [0, 0, -0.06], [Math.PI / 2, 0, 0]);
      addPart(sGeo('rnd_rim', () => new THREE.TorusGeometry(0.39, 0.042, 10, 28)), metalMat, [0, 0, 0.02]);
      addPart(sGeo('rnd_scr', () => new THREE.CircleGeometry(0.37, 28)), faceTexture ? faceMat : accentMat, [0, 0, 0.03]);
      addHeaderPins(4, -0.06, -0.40);
      break;
    }

    case 'ws2812b_pixel_grid': {
      addPart(sGeo('ws_pcb', () => new THREE.BoxGeometry(0.86, 0.12, 0.86)), darkMat, [0, -0.22, 0]);
      const pxGeo = sGeo('ws_px', () => new THREE.BoxGeometry(0.24, 0.10, 0.24));
      const cols = ['#38BDF8', '#10B981', '#F43F5E', '#FBBF24'];
      let ci = 0;
      for (const px of [-0.20, 0.20]) {
        for (const pz of [-0.20, 0.20]) {
          const c = cols[ci % cols.length];
          ci += 1;
          addPart(pxGeo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.65, roughness: 0.2 }), [px, -0.10, pz]);
        }
      }
      addHeaderPins(3, -0.34, -0.34);
      break;
    }

    case 'max7219_dot_matrix': {
      addPart(sGeo('mx_pcb', () => new THREE.BoxGeometry(0.84, 0.84, 0.12)), pcbMat, [0, 0, -0.08]);
      addPart(sGeo('mx_blk', () => new THREE.BoxGeometry(0.76, 0.76, 0.18)), darkMat, [0, 0, 0.06]);
      const dot = sGeo('mx_dot', () => new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10));
      for (let ry = 0; ry < 4; ry += 1) {
        for (let cx = 0; cx < 4; cx += 1) {
          const lit = (ry + cx) % 2 === 0;
          addPart(dot, lit ? accentMat : darkMat, [-0.24 + cx * 0.16, -0.24 + ry * 0.16, 0.16], [Math.PI / 2, 0, 0]);
        }
      }
      break;
    }

    case 'touch_glass_pad': {
      addPart(sGeo('tc_pcb', () => new THREE.BoxGeometry(0.84, 0.66, 0.08)), pcbMat, [0, -0.02, -0.08]);
      addPart(sGeo('tc_glass', () => new THREE.BoxGeometry(0.76, 0.56, 0.06)), glassMat, [0, -0.02, 0.0]);
      addPart(sGeo('tc_ring', () => new THREE.TorusGeometry(0.14, 0.02, 8, 20)), accentMat, [0, -0.02, 0.04]);
      addPart(sGeo('tc_fpc', () => new THREE.BoxGeometry(0.28, 0.18, 0.03)), goldMat, [0, -0.34, -0.04]);
      addHeaderPins(4, -0.08, -0.40);
      break;
    }

    case 'servo_sg90_horn': {
      addPart(sGeo('sv_body', () => new THREE.BoxGeometry(0.74, 0.44, 0.36)), pcbMat, [0, -0.14, 0]);
      addPart(sGeo('sv_ears', () => new THREE.BoxGeometry(0.90, 0.08, 0.36)), pcbMat, [0, -0.02, 0]);
      addPart(sGeo('sv_hub', () => new THREE.CylinderGeometry(0.16, 0.16, 0.18, 16)), darkMat, [0.16, 0.16, 0]);
      addPart(sGeo('sv_horn', () => new THREE.BoxGeometry(0.56, 0.08, 0.14)), accentMat, [0.0, 0.28, 0]);
      addPart(sGeo('sv_scr', () => new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10)), metalMat, [0.16, 0.34, 0]);
      break;
    }

    case 'dc_motor_can': {
      addPart(sGeo('mt_can', () => new THREE.CylinderGeometry(0.28, 0.28, 0.56, 22)), metalMat, [0, -0.06, 0], [0, 0, Math.PI / 2]);
      addPart(sGeo('mt_cap', () => new THREE.CylinderGeometry(0.26, 0.26, 0.08, 22)), darkMat, [-0.30, -0.06, 0], [0, 0, Math.PI / 2]);
      addPart(sGeo('mt_shf', () => new THREE.CylinderGeometry(0.055, 0.055, 0.24, 14)), goldMat, [0.34, -0.06, 0], [0, 0, Math.PI / 2]);
      addPart(sGeo('mt_arm', () => new THREE.BoxGeometry(0.05, 0.26, 0.10)), accentMat, [0.42, 0.02, 0]);
      addFrontBadgeStrip(-0.34, 0.28);
      break;
    }

    case 'dip16_hbridge_ic':
    case 'dip16_shift_ic': {
      addPart(sGeo('dip_body', () => new THREE.BoxGeometry(0.80, 0.22, 0.36)), darkMat, [0, -0.10, 0]);
      addPart(sGeo('dip_dot', () => new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12)), accentMat, [-0.28, 0.02, 0.08]);
      addPart(sGeo('dip_bar', () => new THREE.BoxGeometry(0.46, 0.03, 0.12)), accentMat, [0.08, 0.02, 0]);
      const leg = sGeo('dip_leg', () => new THREE.BoxGeometry(0.045, 0.22, 0.045));
      for (let i = 0; i < 6; i += 1) {
        addPart(leg, metalMat, [-0.30 + i * 0.12, -0.26, 0.20]);
        addPart(leg, metalMat, [-0.30 + i * 0.12, -0.26, -0.20]);
      }
      break;
    }

    case 'piezo_buzzer_drum': {
      addPart(sGeo('bz_body', () => new THREE.CylinderGeometry(0.32, 0.32, 0.36, 22)), darkMat, [0, -0.10, 0]);
      addPart(sGeo('bz_ring', () => new THREE.TorusGeometry(0.28, 0.025, 8, 22)), accentMat, [0, 0.09, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('bz_hole', () => new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16)), metalMat, [0, 0.09, 0]);
      addHeaderPins(2, 0, -0.34);
      break;
    }

    case 'dynamic_speaker_cone': {
      addPart(sGeo('sp_mag', () => new THREE.CylinderGeometry(0.26, 0.26, 0.18, 22)), metalMat, [0, -0.24, 0]);
      addPart(sGeo('sp_rim', () => new THREE.CylinderGeometry(0.38, 0.28, 0.26, 22)), darkMat, [0, -0.02, 0]);
      addPart(sGeo('sp_ring', () => new THREE.TorusGeometry(0.34, 0.035, 8, 24)), accentMat, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
      addPart(sGeo('sp_dome', () => new THREE.SphereGeometry(0.14, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)), darkMat, [0, 0.02, 0]);
      break;
    }

    case 'ov2640_cam_barrel': {
      addPart(sGeo('cam_pcb', () => new THREE.BoxGeometry(0.76, 0.76, 0.12)), darkMat, [0, 0, -0.14]);
      addPart(sGeo('cam_blk', () => new THREE.BoxGeometry(0.46, 0.46, 0.20)), darkMat, [0, 0, 0.02]);
      addPart(sGeo('cam_cyl', () => new THREE.CylinderGeometry(0.20, 0.22, 0.20, 20)), metalMat, [0, 0, 0.18], [Math.PI / 2, 0, 0]);
      addPart(sGeo('cam_lens', () => new THREE.CircleGeometry(0.14, 20)), glassMat, [0, 0, 0.29]);
      addPart(sGeo('cam_fpc', () => new THREE.BoxGeometry(0.30, 0.22, 0.03)), goldMat, [0, -0.36, -0.10]);
      break;
    }

    case 'microsd_slot_metal': {
      addPart(sGeo('sd_pcb', () => new THREE.BoxGeometry(0.84, 0.12, 0.72)), pcbMat, [0, -0.26, 0]);
      addPart(sGeo('sd_can', () => new THREE.BoxGeometry(0.62, 0.12, 0.56)), metalMat, [0, -0.14, -0.02]);
      addPart(sGeo('sd_card', () => new THREE.BoxGeometry(0.44, 0.06, 0.26)), darkMat, [0, -0.14, 0.28]);
      addPart(sGeo('sd_lbl', () => new THREE.BoxGeometry(0.36, 0.03, 0.14)), accentMat, [0, -0.10, 0.30]);
      addHeaderPins(6, -0.30, -0.36);
      break;
    }

    case 'radio_wifi_dipole':
    case 'radio_ble_beacon':
    case 'radio_mesh_ring':
    case 'radio_protocol_node': {
      addPart(pcbFlat, pcbMat, [0, -0.28, 0]);
      addPart(sGeo('rf_can', () => new THREE.BoxGeometry(0.44, 0.18, 0.44)), metalMat, [0, -0.13, 0]);
      if (spec.archetype === 'radio_wifi_dipole') {
        addPart(sGeo('rf_ant', () => new THREE.CylinderGeometry(0.035, 0.045, 0.48, 12)), darkMat, [0, 0.18, -0.16]);
        addPart(sGeo('rf_w1', () => new THREE.TorusGeometry(0.18, 0.022, 8, 20, Math.PI)), accentMat, [0, 0.20, 0.08]);
        addPart(sGeo('rf_w2', () => new THREE.TorusGeometry(0.28, 0.018, 8, 22, Math.PI)), glassMat, [0, 0.20, 0.08]);
      } else if (spec.archetype === 'radio_mesh_ring') {
        addPart(sGeo('rf_ring', () => new THREE.TorusGeometry(0.28, 0.04, 10, 24)), accentMat, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
        addPart(sGeo('rf_n', () => new THREE.SphereGeometry(0.075, 12, 10)), goldMat, [0.28, 0.12, 0]);
        addPart(sGeo('rf_n', () => new THREE.SphereGeometry(0.075, 12, 10)), goldMat, [-0.28, 0.12, 0]);
        addPart(sGeo('rf_n', () => new THREE.SphereGeometry(0.075, 12, 10)), goldMat, [0, 0.12, 0.28]);
      } else if (spec.archetype === 'radio_ble_beacon') {
        addPart(sGeo('rf_oct', () => new THREE.OctahedronGeometry(0.20, 0)), accentMat, [0, 0.16, 0]);
        addPart(sGeo('rf_r', () => new THREE.TorusGeometry(0.26, 0.022, 8, 22)), glassMat, [0, 0.16, 0], [Math.PI / 2, 0, 0]);
      } else {
        addPart(sGeo('rf_node', () => new THREE.BoxGeometry(0.28, 0.28, 0.28)), accentMat, [0, 0.14, 0]);
        addPart(sGeo('rf_halo', () => new THREE.TorusGeometry(0.26, 0.022, 8, 20)), goldMat, [0, 0.14, 0], [Math.PI / 2, 0, 0]);
      }
      addFrontBadgeStrip(-0.28, 0.40);
      break;
    }
  }

  // Always add an invisible bounded hit proxy so raycasting / face-normal placement is rock solid
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(
    sGeo('s_hit_proxy', () => new THREE.BoxGeometry(0.94, 0.94, 0.94)),
    proxyMat
  );
  proxy.userData = { ...pickUserData, ownsGeo: false, ownsMat: true };
  grp.add(proxy);

  return grp;
}
