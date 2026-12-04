# AspirIQ

AspirIQ is planned as a competitive examination preparation platform, beginning with NEET. This repository is currently at the **design-only** stage: it contains product and engineering documentation plus supplied brand assets, but no application code, package manifests, or executable test commands.

## Run locally

Not available yet. Do not infer install or run commands from the planned stack. See [`STACK.md`](STACK.md); this section must be updated after manifests, pinned tool versions, and verified commands are committed.

## Test

No application test suite exists yet. Run the documentation checker tests with `python -m unittest discover -s pipeline -p 'test_*.py'`. The planned critical-journey acceptance-to-test map is [`docs/testing/test-map.md`](docs/testing/test-map.md).

## Find your way

- Product requirements: [`docs/01-product-and-requirements.md`](docs/01-product-and-requirements.md)
- System design and data model: [`docs/02-system-architecture-and-data.md`](docs/02-system-architecture-and-data.md)
- API, authentication, and authorization: [`docs/api/v1.md`](docs/api/v1.md)
- Project context: [`docs/context.md`](docs/context.md)
- Feature index: [`docs/features.md`](docs/features.md)
- Privacy inventory: [`docs/privacy.md`](docs/privacy.md)
- CI/CD readiness: [`docs/pipeline/workflows.md`](docs/pipeline/workflows.md)
- Runner status: [`docs/pipeline/runners.md`](docs/pipeline/runners.md)

## Pipeline

The CI and Doc workflows are proposed in the initial documentation PR. See the workflow registry for their scope and unverified settings. Production deployment is not available.

