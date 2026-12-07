# Security policy

Mintseer never holds private keys or recovery phrases: every signature happens in the user's wallet app through
Mobile Wallet Adapter. Still, a bug in how the app prepares transactions, checks sites or talks to its proxy could
put users at risk, and reports are welcome.

## Reporting a problem

Please report security problems privately through
[GitHub's private vulnerability reporting](https://github.com/kunfahrizalmuha/mintseer/security/advisories/new)
rather than a public issue. Include what you found, how to reproduce it, and which version you tested (Settings,
About shows it).

## Supported versions

Only the latest release on [GitHub Releases](https://github.com/kunfahrizalmuha/mintseer/releases) gets fixes.

## Verifying a download

Release APKs are signed with the Mintseer release key. `apksigner verify --print-certs Mintseer.apk` must show this
SHA-256 certificate fingerprint:

```
67:94:C5:34:73:76:8D:0F:57:DE:D8:5E:D7:3C:88:F9:34:7E:4B:04:75:A8:3F:81:AC:C6:3C:8E:21:40:D1:4A
```

An APK with any other fingerprint was not built by this project.
