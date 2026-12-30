import { useState } from "react";
import { getNotificationSettings, setNotificationSettings } from "../notifications.js";

// iPhone only. Changes apply immediately.
export default function NotificationSettings() {
  const [settings, setSettings] = useState(getNotificationSettings);
  const [refused, setRefused] = useState(false);

  async function change(patch) {
    const ok = await setNotificationSettings(patch);
    setRefused(!ok);
    setSettings(getNotificationSettings());
  }

  return (
    <>
      <div className="settings-title" style={{ marginTop: 14 }}>
        Notifications
      </div>
      <label className="settings-checkbox-row">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => change({ enabled: e.target.checked })}
        />
        Notify me when tasks are due
      </label>
      {settings.enabled && (
        <label className="settings-checkbox-row">
          Alert time
          <input
            type="time"
            value={settings.time}
            onChange={(e) => e.target.value && change({ time: e.target.value })}
          />
        </label>
      )}
      {refused && (
        <div className="settings-note">
          Notifications are blocked. Allow them in iPhone Settings → Notifications →
          Eisenhower Matrix, then try again.
        </div>
      )}
    </>
  );
}
