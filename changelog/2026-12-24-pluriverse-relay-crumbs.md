## 2026-12-24 — The Pluriverse relay no longer holds letters that never end

Found before it was deployed: a letter could come in up to 16,384 frames, each held until the last one came. 120 callers who never sent the last one used 540 MB and brought the program down. Now a letter may come in 64 frames, a frame in 512 bits, and pings are paid for like letters and answered only when nothing waits. With 800 ends that each hold as much as they may, it used 251 MB.
