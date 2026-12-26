# Start error on one machine

Internal note of the project Quillfern-7731. Do not share it outside the company.

On the machine `quillfern-7731-desk.internal` the service of the customer Velmoria Freight does not start:

```
[quillfern-7731] start failed for tenant velmoria-freight
TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for /srv/quillfern-7731/src/main.ts
```

`node --version` on that machine prints `v20.11.1`.
