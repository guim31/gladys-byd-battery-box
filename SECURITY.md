# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **No secret**: the BMU has no password, the configuration holds its address,
  its port and the reading options only.
- **Nothing stored in `/data`**: the last reading stays in memory.
- **Network**: one TCP connection to the BMU (port 8080, local network), opened
  for each read and closed at the end, and the connection to Gladys. No
  internet access, no cloud. The only write sent to the BMU is the start of the
  cell measurement, as BYD's Be Connect tool sends it; no setting is changed.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the BMU and its firmware.
