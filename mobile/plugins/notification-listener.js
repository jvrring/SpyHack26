const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = config => {
  config = AndroidConfig.Permissions.withPermissions(config, ['android.permission.WAKE_LOCK']);
  const packageName = config.android?.package ?? 'dev.tradecraft.app';
  config = withAndroidManifest(config, mod => {
    const queries = mod.modResults.manifest.queries ??= [];
    const action = 'android.provider.Telephony.SMS_DELIVER';
    if (!queries.some(query => query.intent?.some(intent => intent.action?.[0]?.$['android:name'] === action))) {
      queries.push({ intent: [{ action: [{ $: { 'android:name': action } }] }] });
    }
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    const services = application.service ??= [];
    for (const name of ['TradecraftListener', 'TradecraftTask']) {
      const service = { $: { 'android:name': `${packageName}.${name}`, 'android:exported': 'false' } };
      if (services.some(existing => existing.$['android:name'] === service.$['android:name'])) continue;
      if (name === 'TradecraftListener') {
        service.$['android:permission'] = 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE';
        service['intent-filter'] = [{ action: [{ $: { 'android:name': 'android.service.notification.NotificationListenerService' } }] }];
      }
      services.push(service);
    }
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const folder = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...packageName.split('.'));
    await fs.mkdir(folder, { recursive: true });
    const source = await fs.readFile(path.join(__dirname, 'TradecraftListener.kt'), 'utf8');
    await fs.writeFile(path.join(folder, 'TradecraftListener.kt'), source.replace(/^package .+/, `package ${packageName}`));
    return mod;
  }]);
};
