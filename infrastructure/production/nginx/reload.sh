#!/bin/sh
# Picks up renewed certificates. Connections that are open stay open.
(while sleep 6h; do nginx -s reload; done) &
