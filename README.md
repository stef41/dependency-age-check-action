# Dependency Age Check Action

Warn or fail if project dependencies are outdated beyond a threshold. Checks npm (package.json) and Python (requirements.txt) packages against their registries.

## Installation

```yaml
- uses: stef41/dependency-age-check-action@v1
  with:
    max-age-days: '365'
```

## Usage

```yaml
name: Dependency Freshness
on: [push]

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: stef41/dependency-age-check-action@v1
        with:
          max-age-days: '365'
          fail-on-outdated: 'false'
```

### Inputs

| Input | Description | Default |
|-------|-------------|---------|
| `scan-path` | Path to scan | `.` |
| `max-age-days` | Maximum allowed age in days | `365` |
| `fail-on-outdated` | Fail if dependencies are too old | `false` |

### Outputs

| Output | Description |
|--------|-------------|
| `outdated-count` | Number of outdated deps |
| `findings-json` | JSON array of findings |

## Supported Ecosystems

- **npm**: Reads `package.json` (dependencies + devDependencies)
- **Python**: Reads `requirements.txt`

## License

MIT
