# Reverse proxy

Always On TV refuses changes that come from other websites, so your proxy must pass on the original host name. In nginx, add `proxy_set_header Host $http_host;` and `proxy_set_header X-Forwarded-Proto $scheme;` and allow WebSocket upgrades. Change the default password before you make Always On TV reachable from the internet.
