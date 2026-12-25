import type { SystemStatsSnapshot } from '../../shared/types';

interface NavigatorWithDeviceInfo extends Navigator {
  deviceMemory?: number;
  connection?: {
    effectiveType?: string;
    downlink?: number;
  };
  userAgentData?: {
    platform?: string;
  };
  getBattery?: () => Promise<BatteryManagerLike>;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
}

function detectPlatformLabel(nav: NavigatorWithDeviceInfo): string {
  if (nav.userAgentData?.platform) return nav.userAgentData.platform;
  const ua = nav.userAgent || '';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return nav.platform || 'Desktop Browser';
}

export async function collectSystemStats(): Promise<SystemStatsSnapshot> {
  const nav = navigator as NavigatorWithDeviceInfo;
  let batteryLevel: number | null = null;
  let batteryCharging: boolean | null = null;
  let batterySupported = false;

  if (typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      batterySupported = true;
      batteryLevel = Math.round(battery.level * 100);
      batteryCharging = Boolean(battery.charging);
    } catch {
      batterySupported = false;
    }
  }

  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timezone = 'UTC';
  }

  return {
    platform: detectPlatformLabel(nav),
    userAgent: nav.userAgent || '',
    cpuCores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    batteryLevel,
    batteryCharging,
    batterySupported,
    networkOnline: typeof nav.onLine === 'boolean' ? nav.onLine : true,
    connectionType: nav.connection?.effectiveType?.toUpperCase() ?? null,
    downlinkMbps:
      typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null,
    screenResolution: `${window.screen.width} × ${window.screen.height}`,
    viewportSize: `${window.innerWidth} × ${window.innerHeight}`,
    timezone,
    language: nav.language || 'en-US',
  };
}
