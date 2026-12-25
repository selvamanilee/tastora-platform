#!/bin/sh
# Alertmanager reads no environment variables, so write them into its configuration.
set -eu
umask 077
printf %s "$ALERT_SMTP_PASSWORD" > /tmp/smtp-password
cat > /tmp/alertmanager.yml <<EOF
global:
  smtp_smarthost: '$ALERT_SMTP_HOST'
  smtp_from: '$ALERT_EMAIL_FROM'
  smtp_require_tls: $ALERT_SMTP_TLS
$(if [ -n "$ALERT_SMTP_USER" ]; then
  echo "  smtp_auth_username: '$ALERT_SMTP_USER'"
  echo "  smtp_auth_password_file: /tmp/smtp-password"
fi)
route:
  receiver: email
  group_by: [alertname]
  group_wait: 30s
  repeat_interval: 12h
  routes:
    - matchers: [severity="none"]
      receiver: watchdog
      group_wait: 0s
      group_interval: 1m
      # Goes out at the next minute after this, so every five.
      repeat_interval: 4m
    - matchers: [severity="urgent"]
      receiver: email
      group_wait: 0s
      repeat_interval: 1h
inhibit_rules:
  # Without the API nothing else about it is news.
  - source_matchers: [alertname="ApiDown"]
    target_matchers: [alertname=~"SiteDown|ServiceDown|ManyErrors"]
receivers:
  - name: email
    email_configs:
      - to: '$ALERT_EMAIL_TO'
        send_resolved: true
        headers:
          Subject: '{{ if eq .Status "resolved" }}Over: {{ end }}{{ .CommonLabels.severity | title }}: {{ .GroupLabels.alertname }} at Tastora'
        html: ''
        text: '{{ range .Alerts }}{{ .Annotations.summary }}{{ "\n" }}{{ end }}'
  - name: watchdog
$(if [ -n "$WATCHDOG_URL" ]; then
  echo "    webhook_configs: [{ url: '$WATCHDOG_URL', send_resolved: false }]"
fi)
EOF
exec alertmanager --config.file=/tmp/alertmanager.yml --storage.path=/alertmanager
