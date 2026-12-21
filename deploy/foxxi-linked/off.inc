# Default Foxxi dashboard path: never let this API fall through to index.html.
location = /api/linked-course/v1/ask {
  access_log off;
  error_log /dev/null crit;
  add_header Cache-Control "private, no-store" always;
  add_header Referrer-Policy "no-referrer" always;
  add_header Strict-Transport-Security "max-age=31536000" always;
  return 404;
}

location /api/foxxi/citations/v1/ {
  access_log off;
  add_header Cache-Control "private, no-store" always;
  return 404;
}
