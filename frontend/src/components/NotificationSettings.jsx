import { useEffect, useState } from "react";
import { getAlertTime, setAlertTime, notificationPermission } from "../notifications.js";
import { NativeBridge } from "../githubApi.js";

// iPhone only. Notifications are switched on and off in iOS Settings.
export default function NotificationSettings() {
  const [permission, setPermission] = useState(null);
  const [time, setTime] = useState(getAlertTime);

  useEffect(() => {
    const check = () => notificationPermission().then(setPermission).catch(() => {});
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  return (
    <>
      <div className="settings-title" style={{ marginTop: 14 }}>
        Notifications
      </div>
      <div className="settings-note">
        {permission === "granted" ? "On" : permission ? "Off" : "Checking…"}. Turn them on or off,
        and choose sounds and banners, in iPhone Settings.
      </div>
      <button type="button" className="ghost" onClick={() => NativeBridge.openNotificationSettings()}>
        Open iPhone notification settings
      </button>
      <label className="settings-checkbox-row">
        Alert time for tasks without one
        <input
          type="time"
          value={time}
          onChange={(e) => {
            if (!e.target.value) return;
            setTime(e.target.value);
            setAlertTime(e.target.value);
          }}
        />
      </label>

      <div className="settings-title" style={{ marginTop: 14 }}>
        Voice input
      </div>
      <div className="settings-note">
        Tap the mic once and allow access. You can change it later in iPhone Settings.
      </div>
      <button type="button" className="ghost" onClick={() => NativeBridge.openAppSettings()}>
        Open iPhone settings for this app
      </button>
    </>
  );
}
