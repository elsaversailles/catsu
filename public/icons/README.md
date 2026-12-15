# Official cloud architecture icons

These icons are unmodified copies from the providers' official architecture icon packages.
They are always shown with the service's full name next to them.

- `aws/`: AWS Architecture Icons, release 2026-07-31
  (https://aws.amazon.com/architecture/icons/). The group icons are the plain
  `AWS-Cloud` and `Region` versions, not the variant that carries the AWS logo.
  `billing-and-cost-management.svg` is the Cloud Financial Management category
  icon, because the package has no separate icon for that console.
- `azure/`: Azure Architecture Icons, V25
  (https://learn.microsoft.com/en-us/azure/architecture/icons/).
  `entra-id.svg` comes from the Microsoft Entra architecture icons, October 2023
  (https://learn.microsoft.com/en-us/entra/architecture/architecture-icons), because
  V25 has no standalone Microsoft Entra ID icon.
  Microsoft permits use in architectural diagrams, training materials, or documentation.
  Icons may not be cropped, flipped, rotated, distorted or used to represent our own product.

## Where they're used

- Lab architecture diagrams and the lab cards.
- The simulated consoles (`/console/aws`, `/console/azure`): Console Home, the services
  menu, search results and the service name in the header. Services outside a lab are
  shown greyed out with CSS; the icon files themselves are not changed.

**Needs legal review.** AWS's terms describe the icons as being for architecture
diagrams. Using them as service icons in a training simulator goes beyond that, so
Tutorials Dojo should confirm this use with AWS (and Microsoft for the Azure icons)
before launch. The rest of each console keeps its own neutral icons.

Diagrams follow the layout conventions of Lucidchart's AWS and Azure shape libraries
(nested groups, corner group icons, orthogonal connectors). No Lucid assets are used.

## AWS console look (Cloudscape)
The simulated AWS console (`/console/aws`) is built with Cloudscape, AWS's open-source
design system (`@cloudscape-design/components`, Apache-2.0), using its default theme.
The code license allows this use. The default theme closely matches the real AWS console,
so **include it in the same legal review**: confirm with AWS that a training simulator in
this look is acceptable, or switch to a custom Cloudscape theme. The top bar keeps the
Tutorials Dojo mark and "Cloud Sim" name, never the AWS logo. The Azure portal simulator
does not use Cloudscape.
