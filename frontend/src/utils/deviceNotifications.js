export function getDeviceNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export async function requestDeviceNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (window.Notification.permission !== "default") {
    return window.Notification.permission;
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function notifyDeviceNewMessage(msg, { onClick } = {}) {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    window.Notification.permission !== "granted" ||
    !msg
  ) {
    return false;
  }

  const senderName = msg.sender?.full_name || msg.sender?.username || "New message";
  let body = (msg.content || "").trim();
  if (msg.message_type === "image") {
    body = body || "Sent a photo";
  } else if (msg.message_type === "video") {
    body = body || "Sent a video";
  } else if (msg.message_type === "voice") {
    body = "Sent a voice message";
  } else if (!body) {
    body = "Sent you a message";
  }

  try {
    const notif = new window.Notification(senderName, {
      body,
      tag: `cc-msg-${msg.conversation_id}`,
      renotify: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus restrictions
      }
      notif.close();
      if (typeof onClick === "function") {
        onClick();
      }
    };
    return true;
  } catch {
    return false;
  }
}
