## 2026-12-24 — The Pluriverse relay tells its callers apart

On Railway the last entry of `X-Forwarded-For` is one of Railway's own machines, not the caller. So everybody who called the new relay shared the bounds that are meant for one address. It was seen on the day it was first put up, before anything used it. The relay now takes the caller from the header named in `CALLER_HEADER`, which is `X-Real-IP` in its image. `GET /you` answers with the address a caller is counted under, and only with their own.
