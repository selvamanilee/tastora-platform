# Backs up and restores the database and files. Build from the repository root:
#   podman build -f infrastructure/podman/backup.Containerfile -t tastora-backup .
# PostgreSQL's tools must be at least as new as the server.
FROM docker.io/library/postgres:17-bookworm
COPY --from=docker.io/rclone/rclone:1.71.2 /usr/local/bin/rclone /usr/local/bin/rclone
COPY infrastructure/production/backup/ /usr/local/bin/
RUN install -d -o postgres -g postgres /metrics
USER postgres
ENTRYPOINT ["bash"]
CMD ["/usr/local/bin/backup.sh", "always"]
