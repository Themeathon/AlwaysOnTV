# Reverse proxy

You only need this page if you want to reach Always On TV through your own domain, for example over https.

> [!IMPORTANT]
> Change the default password before you make Always On TV available on the internet.

Your proxy has to do two things: pass on the original host name and allow WebSocket connections. Without the host name, Always On TV thinks that your changes come from another website and refuses them.

For nginx, put this inside your `server` block:

```nginx
location / {
    proxy_pass http://localhost:8085;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

If you use [Twitch](../integrations/twitch.md) or the [YouTube title](../integrations/youtube.md), add the callback URL with your new address to those apps as well.
