# Running your own relay

The relay lets the watch and the PC find each other when they are not in the same place. It is a pipe that cannot read what goes through: every frame is sealed with a key that only the watch and the PC have. It keeps nothing. With the cable, or with no relay set, walkie does not use it.

You need a machine with a public name and TLS on port 443. The watch connects with `wss://` and checks the certificate: it has to chain to Let's Encrypt's ISRG Root X1 or X2, the only roots in the firmware. `node tools/check-relay-roots.mjs relay.example.com` tells you whether yours does.

## With Docker and Caddy

Caddy gets the certificate. Put this `compose.yaml` beside the repository's `relay` folder and change the name:

```yaml
services:
  relay:
    build: ./relay
    restart: unless-stopped
    environment:
      MAX_CONNECTIONS: 16
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes: ["caddy:/data"]
    command: caddy reverse-proxy --from relay.example.com --to relay:8080
volumes:
  caddy:
```

```bash
docker compose up -d
curl https://relay.example.com/healthz
```

The second command prints `ok`. Then, on the PC:

```bash
node bridge/bin/walkie.js relay relay.example.com
```

When the PC has a pairing key this tells the watch first, so have it connected.

## On Fly.io

`relay/fly.toml` is the file for `fly deploy`. Change the app's name and region first.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `PORT` | 8080 | the port it listens on |
| `HOST` | 0.0.0.0 | the address it listens on |
| `MAX_CONNECTIONS` | 64 | connections at once, watches and PCs together |
| `MAX_PER_IP` | 8 | connections from one address |
| `ROOMS` | any | the rooms it serves, with commas between. `walkie relay --room` on your PC shows what to put here |
| `TRUST_PROXY` | off | `1` reads the client's address from Fly's header. Leave it off behind any other proxy |

Behind Caddy every connection comes from the same address, so `MAX_PER_IP` counts all of them together: raise it to `MAX_CONNECTIONS` when more than four watches use the relay.

A connection that sends more than 256 KB a second for long, or a peer that has 512 KB waiting, loses frames, and the link notices. Once an hour the relay logs its counters: how many rooms, connections and frames, and nothing about who.

## What the relay can see

- The room number, which comes from the pairing key by a one-way function, and when each side is connected.
- The size and the time of each frame.

It cannot read or forge a frame. It can drop or delay one, and then the link notices.
