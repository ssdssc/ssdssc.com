export function generateVercelStyleId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let shortCode = "";
  for (let i = 0; i < 5; i++) {
    shortCode += chars[bytes[i] % chars.length];
  }

  const hexBytes = new Uint8Array(6);
  crypto.getRandomValues(hexBytes);
  let hexSuffix = "";
  for (let i = 0; i < 6; i++) {
    hexSuffix += hexBytes[i].toString(16).padStart(2, "0");
  }

  return `sin1::${shortCode}-${Date.now()}-${hexSuffix}`;
}

export function buildPausedHtml(): string {
  const rayId = generateVercelStyleId();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Deployment Paused</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      width: 100%;
      background: #000000;
      color: #ffffff;
      overflow: hidden;
    }
    ::selection {
      background: #79ffe1;
      color: #000000;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100dvh;
      font-family: Arial, Helvetica, sans-serif;
    }
    .msg {
      padding: 0 16px;
      text-align: center;
      font-size: 21px;
      font-weight: 400;
      color: #ffffff;
    }
    @media (min-width: 600px) {
      .msg { font-size: 22px; }
    }
    .ray {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      white-space: nowrap;
      font-family: Consolas, ui-monospace, SFMono-Regular, Menlo, Monaco, "Courier New", monospace;
      font-size: 13px;
      font-weight: 400;
      color: #9a9a9a;
    }
  </style>
</head>
<body>
  <p class="msg">This deployment is temporarily paused</p>
  <span class="ray">${rayId}</span>
</body>
</html>`;
}
