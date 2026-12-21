import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionContext, propertyScopeWhere, captureReviewWhere, can, SessionContext } from "@/lib/session-context";
import { evidenceScopeWhere } from "@/lib/tenant-scope";
import { prisma } from "@/lib/prisma";
import { getLatestHealthSnapshot, getDataConfidenceWarnings, CategoryBreakdownEntry } from "@/lib/scoring";
import { ScoringCategory } from "@/lib/scoring-categories";
import { getPropertyInteriorStatus } from "@/lib/matterport-service";
import { getPropertyExteriorData } from "@/lib/drone-service";
import { getSiteMapData } from "@/lib/site-map";
import { getProperty360Data } from "@/lib/image-360-service";
import { openRouteForProperty } from "@/lib/capture-job-service";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { formatCents, formatDate, eventLabel, formatRelativeTime } from "@/lib/format";
import { PropertyTabs } from "@/components/property/PropertyTabs";
import { PropertyHeaderStats } from "@/components/property/PropertyHeaderStats";
import { OverviewTab } from "@/components/property/OverviewTab";
import { DocumentSearchBox } from "@/components/property/DocumentSearchBox";
import { AskAiInline } from "@/components/ai/AskAiInline";
import { InteriorManager, InteriorStatusData } from "@/components/interior/InteriorManager";
import { ExteriorManager, DroneCaptureData, MarkerData } from "@/components/exterior/ExteriorManager";
import { DroneMapViewer } from "@/components/drone/DroneMapViewer";
import { droneMapLayersFor } from "@/lib/drone-map-layers";
import { SiteMap } from "@/components/property/SiteMap";
import { Photo360Gallery } from "@/components/media/Photo360Gallery";
import { NearbyProperties } from "@/components/property/NearbyProperties";
import { recordProductEvent } from "@/lib/analytics";
import { FINISHED_ASSESSMENT_STATUSES } from "@/lib/assessment-progress";
import { listPrograms, listProjects } from "@/lib/project-service";
import { ProjectTable } from "@/components/project/ProjectTable";
import { NewProjectForm } from "@/components/project/NewProjectForm";
import { listOverlays } from "@/lib/overlay-service";
import { OVERLAY_CATEGORY_LABELS } from "@/lib/overlay-validation";
import { OverlayManager } from "@/components/property/OverlayManager";
import { SpatialEmbeds } from "@/components/property/SpatialEmbeds";
import { DocumentFlags } from "@/components/property/DocumentFlags";
import { ReferenceDocuments } from "@/components/property/ReferenceDocuments";
import { listConnectedTours, listEmbeds } from "@/lib/embed-service";
import { getPropertyMedia } from "@/lib/media-gallery";
import { getVocabulary } from "@/lib/tag-service";
import { myCollections } from "@/lib/collection-service";
import { MediaGallery } from "@/components/media/MediaGallery";
import { InsurancePolicies } from "@/components/property/InsurancePolicies";
import { listPolicies } from "@/lib/insurance-service";
import { AssetSuggestions } from "@/components/asset/AssetSuggestions";
import { MatterportImportButton } from "@/components/asset/MatterportImportButton";
import { listAssetSuggestions } from "@/lib/ai/asset-suggestions";
import { AddKitchenEquipmentButton } from "@/components/kitchen/AddKitchenEquipmentButton";
import { KITCHEN_ZONES, findKitchenEquipment } from "@/lib/restaurant-kitchen";
import { listExpiries } from "@/lib/expiry-service";
import { pinUrl } from "@/lib/asset-location-service";
import { StoreExpirationsPanel } from "@/components/expiry/StoreExpirationsPanel";

async function loadProperty(propertyId: string, ctx: Awaited<ReturnType<typeof getSessionContext>>) {
  if (!ctx) return null;
  return prisma.property.findFirst({ where: { AND: [{ id: propertyId }, propertyScopeWhere(ctx)] } });
}

export default async function PropertyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; capture?: string }>;
}) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");

  const { id } = await params;
  const { tab = "overview", capture } = await searchParams;

  const property = await loadProperty(id, ctx);
  if (!property) notFound();

  // Product analytics (§105). After the scope check: a blocked request is
  // not a property view, and recording one would inflate adoption with
  // access failures. Awaited but never able to throw, and flagged
  // automatically when the viewer is support impersonating.
  await recordProductEvent(ctx, "property.viewed");

  const health = await getLatestHealthSnapshot(property.id);

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <Link href="/properties" className="text-xs text-muted hover:text-brand">
            ← Properties
          </Link>
          {can(ctx, "canManageProperties") ? (
            <Link href={`/properties/${property.id}/onboarding`} className="text-xs font-medium text-brand hover:underline">
              Deep Property Setup →
            </Link>
          ) : null}
        </div>
        <h1 className="mt-1 text-xl font-semibold text-foreground">{property.name}</h1>
        <p className="text-sm text-muted">
          {property.addressLine1}, {property.city}, {property.state}
          {property.customerPropertyId ? ` · ${property.customerPropertyId}` : ""}
        </p>
        <div className="mt-2">
          <PropertyHeaderStats health={health} />
        </div>
      </div>

      <PropertyTabs propertyId={property.id} active={tab} showInsurance={can(ctx, "canManageInsurance")} />

      <TabContent propertyId={property.id} tab={tab} captureId={capture} propertyName={property.name} ctx={ctx} />
    </div>
  );
}

async function TabContent({
  propertyId,
  tab,
  captureId,
  propertyName,
  ctx,
}: {
  propertyId: string;
  tab: string;
  captureId?: string;
  propertyName: string;
  ctx: SessionContext;
}) {
  const canViewAI = ctx.permissions.includes("canViewAI");
  switch (tab) {
    case "assets":
      return <AssetsTab propertyId={propertyId} canManageAssets={can(ctx, "canManageAssets")} ctx={ctx} />;
    case "issues":
      return <IssuesTab propertyId={propertyId} />;
    case "assessments":
      return <AssessmentsTab propertyId={propertyId} />;
    case "documents":
      return <DocumentsTab propertyId={propertyId} canManage={can(ctx, "canManageProperties")} />;
    case "history":
      return <HistoryTab propertyId={propertyId} />;
    case "site-map":
      return <SiteMapTab propertyId={propertyId} captureId={captureId} ctx={ctx} />;
    case "interior":
      return <InteriorTab propertyId={propertyId} ctx={ctx} />;
    case "360":
      return <Photo360Tab propertyId={propertyId} ctx={ctx} />;
    case "exterior":
      return <ExteriorTab propertyId={propertyId} captureId={captureId} ctx={ctx} />;
    case "digital-twin":
      return <DigitalTwinTab propertyId={propertyId} ctx={ctx} />;
    case "projects":
      return <ProjectsTab propertyId={propertyId} ctx={ctx} />;
    case "media":
      return <MediaTab propertyId={propertyId} ctx={ctx} />;
    case "reports":
      return <ReportsTab propertyId={propertyId} propertyName={propertyName} />;
    case "insurance":
      return <InsuranceTab propertyId={propertyId} ctx={ctx} />;
    case "ai":
      return canViewAI ? (
        <AskAiInline placeholder="What's wrong with this property?" propertyId={propertyId} propertyName={propertyName} />
      ) : (
        <EmptyState title="AI is not enabled for your role" />
      );
    default:
      return <OverviewTabLoader propertyId={propertyId} ctx={ctx} />;
  }
}

async function OverviewTabLoader({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const [property, health, openIssueCount, criticalIssueCount, assetCount, criticalAssetCount, lastAssessment, matterportLink, droneCapture, warnings] =
    await Promise.all([
      prisma.property.findUniqueOrThrow({ where: { id: propertyId } }),
      getLatestHealthSnapshot(propertyId),
      prisma.issue.count({ where: { propertyId, status: { in: ["OPEN", "TRIAGED", "ASSIGNED", "IN_PROGRESS"] } } }),
      prisma.issue.count({ where: { propertyId, severity: "CRITICAL", status: { in: ["OPEN", "TRIAGED", "ASSIGNED", "IN_PROGRESS"] } } }),
      prisma.asset.count({ where: { propertyId, status: "ACTIVE" } }),
      prisma.asset.count({ where: { propertyId, status: "ACTIVE", criticalityScore: { gte: 4 } } }),
      prisma.assessment.findFirst({ where: { propertyId, status: { in: FINISHED_ASSESSMENT_STATUSES } }, orderBy: { completedAt: "desc" } }),
      prisma.matterportPropertyLink.findFirst({
        where: { propertyId, ...captureReviewWhere(ctx) },
        orderBy: { linkedAt: "desc" },
      }),
      prisma.droneCapture.findFirst({
        where: { propertyId, status: "READY", ...captureReviewWhere(ctx) },
        orderBy: { capturedAt: "desc" },
      }),
      getDataConfidenceWarnings(propertyId),
    ]);

  return (
    <div className="space-y-4">
      <OverviewTab
        property={property}
        health={
          health
            ? {
                ...health,
                categoryBreakdown: health.categoryBreakdown as unknown as Record<ScoringCategory, CategoryBreakdownEntry>,
              }
            : null
        }
        counts={{ openIssues: openIssueCount, criticalIssues: criticalIssueCount, assetCount, criticalAssetCount }}
        lastAssessment={lastAssessment?.completedAt ?? null}
        lastInteriorCapture={matterportLink?.linkedAt ?? null}
        lastExteriorCapture={droneCapture?.capturedAt ?? null}
        warnings={warnings}
      />
      <ReferenceDocuments propertyId={propertyId} flag="showInInfoTab" title="Key documents" />
      {/* Spatial (§11): this ordering is computed by PostGIS, not in JS. */}
      <NearbyProperties
        ctx={ctx}
        propertyId={propertyId}
        latitude={property.latitude}
        longitude={property.longitude}
      />
    </div>
  );
}

async function AssetsTab({ propertyId, canManageAssets, ctx }: { propertyId: string; canManageAssets: boolean; ctx: SessionContext }) {
  const assets = await prisma.asset.findMany({
    where: { propertyId },
    orderBy: { healthScore: "asc" },
    include: { area: { select: { name: true } } },
  });
  // The AI inventory tools belong to the people who may add assets.
  const canSuggest = can(ctx, "canManageAssets");
  const [suggestions, photos] = canSuggest
    ? await Promise.all([
        listAssetSuggestions(ctx, propertyId),
        prisma.evidence.findMany({
          where: { AND: [evidenceScopeWhere(ctx), { propertyId, type: { in: ["PHOTO", "IMAGE_360", "DRONE_IMAGE"] } }] },
          orderBy: [{ captureDate: "desc" }, { createdAt: "desc" }],
          take: 60,
          select: { id: true, type: true },
        }),
      ])
    : [[], []];
  const matterportLinked =
    canSuggest && (await prisma.matterportPropertyLink.count({ where: { propertyId } })) > 0;
  const suggester = canSuggest ? (
    <Card className="mb-4">
      <CardHeader title="Find assets with AI" subtitle="Suggests the equipment visible in your photos, for you to confirm" />
      <CardBody>
        {matterportLinked ? (
          <div className="mb-4">
            <MatterportImportButton propertyId={propertyId} />
          </div>
        ) : null}
        <AssetSuggestions
          propertyId={propertyId}
          photos={photos}
          hasAssets={assets.length > 0}
          suggestions={suggestions.map((x) => ({
            id: x.id,
            evidenceId: x.evidenceId,
            name: x.name,
            assetType: x.assetType,
            category: x.category,
            location: x.location,
            notes: x.notes,
            confidence: x.confidence,
          }))}
        />
      </CardBody>
    </Card>
  ) : null;
  const hasKitchen = assets.some((a) => findKitchenEquipment(a.assetType));
  const kitchenAction = canManageAssets ? <AddKitchenEquipmentButton propertyId={propertyId} hasKitchen={hasKitchen} /> : null;

  if (assets.length === 0) {
    return (
      <div className="space-y-3">
        {suggester}
        <EmptyState title="No assets recorded yet" description="Add assets to start tracking condition, cost, and history for this property." />
        {kitchenAction ? (
          <div className="flex flex-wrap items-center gap-3">
            {kitchenAction}
            <span className="text-xs text-muted">For a restaurant: lists every piece of kitchen equipment, zone by zone.</span>
          </div>
        ) : null}
      </div>
    );
  }

  // Kitchen zones first, in walk-through order; then any other area; then
  // assets with no area at all.
  const zoneOrder = new Map(KITCHEN_ZONES.map((z, i) => [z.name, i]));
  const groups = new Map<string, typeof assets>();
  for (const a of assets) {
    const key = a.area?.name ?? "";
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  const groupNames = [...groups.keys()].sort((x, y) => {
    const rank = (n: string) => (n === "" ? Number.MAX_SAFE_INTEGER : (zoneOrder.get(n) ?? KITCHEN_ZONES.length));
    return rank(x) - rank(y) || x.localeCompare(y);
  });
  const showGroups = groupNames.length > 1 || groupNames[0] !== "";

  return (
    <div className="space-y-3">
      {suggester}
      {kitchenAction ? <div className="flex justify-end">{kitchenAction}</div> : null}
      {groupNames.map((groupName) => (
        <Card key={groupName || "none"}>
          {showGroups ? <CardHeader title={groupName || "No area"} subtitle={`${groups.get(groupName)!.length} assets`} /> : null}
          <CardBody className="p-0">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Asset</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 font-medium">Criticality</th>
                  <th className="px-3 py-2.5 font-medium">Condition</th>
                  <th className="px-3 py-2.5 font-medium">Health</th>
                  <th className="px-5 py-2.5 text-right font-medium">Replacement Cost</th>
                </tr>
              </thead>
              <tbody>
                {groups.get(groupName)!.map((a) => {
                  const kitchen = findKitchenEquipment(a.assetType);
                  return (
                    <tr key={a.id} className="border-b border-border last:border-0 hover:bg-zinc-50">
                      <td className="px-5 py-3">
                        <Link href={`/assets/${a.id}`} className="font-medium text-foreground hover:text-brand">
                          {a.name}
                        </Link>
                        {a.serialNumber ? <p className="text-xs text-muted">SN: {a.serialNumber}</p> : null}
                        {kitchen ? <p className="text-xs text-muted">{kitchen.item.function} · {kitchen.item.checkpoints.length} checkpoints</p> : null}
                      </td>
                      <td className="px-3 py-3 text-muted">{a.assetType}</td>
                      <td className="px-3 py-3 tabular-nums">{a.criticalityScore}</td>
                      <td className="px-3 py-3 tabular-nums">{a.conditionScore ?? "—"}</td>
                      <td className="px-3 py-3 tabular-nums">{a.healthScore ?? "—"}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{a.replacementCost ? formatCents(a.replacementCost) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

async function IssuesTab({ propertyId }: { propertyId: string }) {
  const issues = await prisma.issue.findMany({
    where: { propertyId },
    orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
    include: { asset: { select: { name: true } } },
  });
  if (issues.length === 0) {
    return <EmptyState title="No issues recorded" description="Issues from assessments, drone/Matterport review, or manual reports will show up here." />;
  }
  return (
    <div className="space-y-2">
      {issues.map((issue) => (
        <Card key={issue.id}>
          <CardBody className="flex items-center justify-between">
            <div>
              <Link href={`/issues/${issue.id}`} className="font-medium text-foreground hover:text-brand">
                {issue.title}
              </Link>
              <p className="text-xs text-muted">
                {issue.asset ? `${issue.asset.name} · ` : ""}
                {issue.estimatedCost ? `est. ${formatCents(issue.estimatedCost)}` : "no estimate"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={issue.status} />
              <SeverityBadge severity={issue.severity} />
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

async function AssessmentsTab({ propertyId }: { propertyId: string }) {
  const assessments = await prisma.assessment.findMany({
    where: { propertyId },
    orderBy: { createdAt: "desc" },
    include: { template: { select: { name: true } }, inspector: { select: { name: true } } },
  });
  if (assessments.length === 0) {
    return <EmptyState title="No assessments yet" description="Scheduled and completed assessments for this property will appear here." />;
  }
  return (
    <Card>
      <CardBody className="p-0">
        <ul>
          {assessments.map((a) => (
            <li key={a.id} className="flex items-center justify-between border-b border-border px-5 py-3 text-sm last:border-0">
              <div>
                <Link href={`/assessments/${a.id}`} className="font-medium text-foreground hover:text-brand">
                  {a.template.name}
                </Link>
                <p className="text-xs text-muted">Inspector: {a.inspector.name}</p>
              </div>
              <div className="text-right">
                <StatusBadge status={a.status} />
                <p className="mt-1 text-xs text-muted">{formatDate(a.completedAt ?? a.scheduledFor)}</p>
              </div>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

async function DocumentsTab({ propertyId, canManage }: { propertyId: string; canManage: boolean }) {
  const documents = await prisma.document.findMany({ where: { propertyId }, orderBy: { updatedAt: "desc" }, include: { versions: { take: 1, orderBy: { versionNumber: "desc" } } } });
  return (
    <div>
      <DocumentSearchBox propertyId={propertyId} />
      {documents.length === 0 ? (
        <EmptyState title="No documents uploaded" description="Warranties, inspection reports, permits, and floor plans will appear here." />
      ) : (
        <Card>
          <CardBody className="p-0">
            <ul>
              {documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between border-b border-border px-5 py-3 text-sm last:border-0">
                  <div>
                    {d.versions.length > 0 ? (
                      <a href={`/api/v1/documents/${d.id}/download`} className="font-medium text-foreground hover:text-brand">
                        {d.title}
                      </a>
                    ) : (
                      <p className="font-medium text-foreground">{d.title}</p>
                    )}
                    <p className="text-xs text-muted">
                      {d.documentType.replace(/_/g, " ")}
                      {d.indexStatus === "INDEXED" ? " · text indexed" : d.indexStatus === "UNSUPPORTED" ? " · not text-searchable" : d.indexStatus === "FAILED" ? " · indexing failed" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    {canManage ? (
                      <DocumentFlags documentId={d.id} showInInfoTab={d.showInInfoTab} availableInCapture={d.availableInCapture} />
                    ) : null}
                    <span className="text-xs text-muted">{formatDate(d.updatedAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

async function HistoryTab({ propertyId }: { propertyId: string }) {
  const events = await prisma.event.findMany({ where: { propertyId }, orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { name: true } } } });
  if (events.length === 0) {
    return <EmptyState title="No history yet" description="Every property update, capture, condition change, and issue is recorded here automatically." />;
  }
  return (
    <Card>
      <CardBody className="p-0">
        <ul>
          {events.map((e) => (
            <li key={e.id} className="flex items-center justify-between border-b border-border px-5 py-2.5 text-sm last:border-0">
              <div>
                <p className="text-foreground">{eventLabel(e.type)}</p>
                {e.actor ? <p className="text-xs text-muted">{e.actor.name}</p> : null}
              </div>
              <span className="text-xs text-muted">{formatRelativeTime(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

async function SiteMapTab({
  propertyId,
  captureId,
  ctx,
}: {
  propertyId: string;
  captureId?: string;
  ctx: SessionContext;
}) {
  const [data, overlays, floors] = await Promise.all([
    getSiteMapData(ctx, propertyId, captureId),
    listOverlays(ctx, propertyId),
    prisma.floor.findMany({ where: { building: { propertyId } }, select: { id: true, name: true }, orderBy: { level: "asc" } }),
  ]);
  return (
    <>
      <SiteMap
        token={process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? null}
        property={data.property}
        captures={data.captures.map((c) => ({
          id: c.id,
          capturedAt: c.capturedAt ? c.capturedAt.toISOString() : null,
          droneModel: c.droneModel,
          status: c.status,
        }))}
        selectedCaptureId={data.selectedCaptureId}
        // Serialised here: a Date does not survive the server/client boundary
        // as a Date, and formatting on the server would pin the output to the
        // server's locale rather than the viewer's.
        lastCaptureAt={data.lastCaptureAt ? data.lastCaptureAt.toISOString() : null}
        totalMedia={data.totalMedia}
        layers={data.layers}
        canAnnotate={can(ctx, "canManageProperties")}
        overlays={overlays.map((o) => ({
          id: o.id,
          kind: o.kind,
          name: o.name,
          categoryLabel: OVERLAY_CATEGORY_LABELS[o.category] ?? o.category,
          north: o.north,
          south: o.south,
          east: o.east,
          west: o.west,
          defaultOpacity: o.defaultOpacity,
          isDefault: o.isDefault,
        }))}
      />
      <OverlayManager
        propertyId={propertyId}
        canManage={can(ctx, "canManageProperties")}
        center={
          data.property.latitude !== null && data.property.longitude !== null
            ? { latitude: data.property.latitude, longitude: data.property.longitude }
            : null
        }
        floors={floors}
        overlays={overlays.map((o) => ({
          id: o.id,
          kind: o.kind,
          category: o.category,
          name: o.name,
          floorName: o.floor?.name ?? null,
          capturedAt: o.capturedAt ? o.capturedAt.toISOString() : null,
          isDefault: o.isDefault,
          sizeBytes: o.sizeBytes,
        }))}
      />
    </>
  );
}

async function InteriorTab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const status = await getPropertyInteriorStatus(ctx, propertyId);
  // Expirations and pins are for people who manage or view the portfolio; a
  // contractor's login reaches this tab only to deliver capture work.
  const mayRead = can(ctx, "canManageAssets") || can(ctx, "canViewPortfolio");
  const expirations = mayRead ? await listExpiries(ctx, { propertyId }) : [];
  const embedUrl = status.link?.viewerConfig?.embedUrl ?? null;
  const pins = (status.link?.references ?? [])
    .filter((r) => r.asset && r.sweepId)
    .map((r) => ({ id: r.id, label: r.label, asset: r.asset as { id: string; name: string }, url: pinUrl(embedUrl, r.sweepId as string) }));
  return (
    <div className="space-y-4">
      <InteriorManager
        propertyId={propertyId}
        data={status as unknown as InteriorStatusData}
        canManageIntegrations={can(ctx, "canManageIntegrations")}
        canPerformCapture={can(ctx, "canPerformCapture")}
      />
      {mayRead && (status.link || expirations.length > 0) ? (
        <StoreExpirationsPanel propertyId={propertyId} expirations={expirations} pins={pins} canReport />
      ) : null}
    </div>
  );
}

async function Photo360Tab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const [{ panoramas, enabled, location }, route] = await Promise.all([
    getProperty360Data(ctx, propertyId),
    openRouteForProperty(ctx, propertyId),
  ]);
  return (
    <Photo360Gallery
      propertyId={propertyId}
      enabled={enabled}
      location={location}
      route={route ? { label: route.jobTitle, shots: route.shots } : null}
      canImport={can(ctx, "canUploadEvidence") && can(ctx, "canPerformCapture")}
      panoramas={panoramas.map((p) => ({
        ...p,
        // Serialised here: a Date does not cross the server/client boundary as
        // a Date, and formatting it on the server would pin the output to the
        // server's locale rather than the viewer's.
        capturedAt: p.capturedAt ? p.capturedAt.toISOString() : null,
      }))}
    />
  );
}

async function ExteriorTab({
  propertyId,
  captureId,
  ctx,
}: {
  propertyId: string;
  captureId?: string;
  ctx: SessionContext;
}) {
  const [{ captures, markers, selectedCaptureId }, assets, issues] = await Promise.all([
    getPropertyExteriorData(ctx, propertyId, captureId),
    prisma.asset.findMany({ where: { propertyId, status: "ACTIVE" }, select: { id: true, name: true }, take: 200 }),
    prisma.issue.findMany({
      where: { propertyId, status: { in: ["OPEN", "TRIAGED", "ASSIGNED", "IN_PROGRESS"] } },
      select: { id: true, title: true, severity: true },
      take: 200,
    }),
  ]);
  const mapLayers = droneMapLayersFor(
    captures.map((c) => ({
      id: c.id,
      capturedAt: c.capturedAt,
      createdAt: c.createdAt,
      outputs: c.datasets.flatMap((d) => d.outputs),
    })),
  );
  return (
    <div className="space-y-4">
      {mapLayers.length > 0 ? (
        <DroneMapViewer
          token={process.env.NEXT_PUBLIC_MAPBOX_TOKEN || null}
          layers={mapLayers}
          canPrepareDeepZoom={can(ctx, "canPerformCapture")}
        />
      ) : null}
      <ExteriorManager
        propertyId={propertyId}
        captures={captures as unknown as DroneCaptureData[]}
        selectedCaptureId={selectedCaptureId}
        markers={markers as unknown as MarkerData[]}
        canPerformCapture={can(ctx, "canPerformCapture")}
        canManageAssets={can(ctx, "canManageAssets")}
        assets={assets}
        issues={issues}
      />
    </div>
  );
}

async function DigitalTwinTab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const [pointClouds, embeds, floors, connectedTours] = await Promise.all([
    prisma.droneOutput.findMany({
      where: {
        outputType: { in: ["POINT_CLOUD", "MESH_3D"] },
        dataset: { capture: { propertyId, ...captureReviewWhere(ctx) } },
      },
    }),
    listEmbeds(ctx, propertyId),
    prisma.floor.findMany({ where: { building: { propertyId } }, select: { id: true, name: true }, orderBy: { level: "asc" } }),
    listConnectedTours(ctx, propertyId),
  ]);
  return (
    <Card>
      <CardHeader title="Digital Twin" subtitle="Hosted 3D viewers, and point cloud / mesh outputs from drone processing" />
      <CardBody className="space-y-6">
        <SpatialEmbeds
          propertyId={propertyId}
          canManage={can(ctx, "canManageProperties")}
          floors={floors}
          embeds={embeds.map((e) => ({
            id: e.id,
            kind: e.kind,
            name: e.name,
            url: e.url,
            floorId: e.floorId,
            floorName: e.floor?.name ?? null,
            capturedAt: e.capturedAt ? e.capturedAt.toISOString() : null,
          }))}
          connectedTours={connectedTours.map((t) => ({
            id: t.id,
            name: t.name,
            url: t.url,
            capturedAt: t.capturedAt ? t.capturedAt.toISOString() : null,
          }))}
        />
        <div>
          <h3 className="mb-2 text-sm font-semibold text-foreground">Drone 3D outputs</h3>
          {pointClouds.length === 0 ? (
            <EmptyState title="No 3D twin data yet" description="Point cloud and mesh outputs from drone processing jobs will be listed here." />
          ) : (
            <ul className="space-y-1 text-sm">
              {pointClouds.map((o) => (
                <li key={o.id}>{o.outputType} — {formatDate(o.createdAt)}</li>
              ))}
            </ul>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

async function InsuranceTab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  // Not just hidden from the tab bar: a link typed by hand gets the same answer.
  if (!can(ctx, "canManageInsurance")) {
    return <EmptyState title="Not available" description="Insurance details are visible to Owners and Portfolio Admins only." />;
  }
  const policies = await listPolicies(ctx, propertyId);
  return (
    <Card>
      <CardHeader title="Insurance" subtitle="Who insures this property and when it renews" />
      <CardBody>
        <InsurancePolicies
          propertyId={propertyId}
          policies={policies.map((p) => ({
            id: p.id,
            policyType: p.policyType,
            providerName: p.providerName,
            brokerName: p.brokerName,
            brokerEmail: p.brokerEmail,
            brokerPhone: p.brokerPhone,
            contactName: p.contactName,
            renewalDate: p.renewalDate.toISOString(),
          }))}
        />
      </CardBody>
    </Card>
  );
}

async function ReportsTab({ propertyId, propertyName }: { propertyId: string; propertyName: string }) {
  return (
    <Card>
      <CardHeader title="Reports" />
      <CardBody className="space-y-2 text-sm">
        <p className="text-muted">Generate a report for {propertyName}:</p>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/v1/reports/property-condition?propertyId=${propertyId}&format=pdf`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Property Condition Report (PDF)
          </a>
          <a href={`/api/v1/reports/executive-summary?propertyId=${propertyId}`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Executive Summary (PDF)
          </a>
          <a href={`/api/v1/reports/property-condition?propertyId=${propertyId}&format=csv`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Property Condition Report (CSV)
          </a>
          <a href={`/api/v1/reports/compliance?propertyId=${propertyId}&format=pdf`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Compliance and Insurance Record (PDF)
          </a>
          <a href={`/api/v1/reports/compliance?propertyId=${propertyId}&format=csv`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Expiration Register (CSV)
          </a>
          <a href={`/api/v1/reports/capital-exposure?propertyId=${propertyId}&format=csv`} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-zinc-50">
            Capital Exposure Report (CSV)
          </a>
        </div>
      </CardBody>
    </Card>
  );
}

async function ProjectsTab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const canManage = can(ctx, "canManageProperties");
  const [{ items }, programs, property] = await Promise.all([
    listProjects(ctx, { propertyId }),
    canManage ? listPrograms(ctx) : [],
    prisma.property.findUniqueOrThrow({ where: { id: propertyId }, select: { id: true, name: true } }),
  ]);
  return (
    <div className="space-y-3">
      {canManage ? <NewProjectForm properties={[property]} programs={programs} defaultPropertyId={propertyId} /> : null}
      {items.length === 0 ? (
        <EmptyState
          title="No projects at this property"
          description="A project gathers one engagement here — its team, documents and assessments."
        />
      ) : (
        <ProjectTable projects={items} showProperty={false} />
      )}
    </div>
  );
}

async function MediaTab({ propertyId, ctx }: { propertyId: string; ctx: SessionContext }) {
  const canCollect = can(ctx, "canViewPortfolio");
  const [{ items, truncated }, vocabulary, collections] = await Promise.all([
    getPropertyMedia(ctx, propertyId),
    getVocabulary(ctx, propertyId),
    canCollect ? myCollections(ctx) : [],
  ]);
  return (
    <MediaGallery
      items={items}
      truncated={truncated}
      tagTypes={vocabulary.map((t) => ({ id: t.id, name: t.name, allowMultiple: t.allowMultiple, values: t.values }))}
      collections={collections}
      canEdit={can(ctx, "canUploadEvidence")}
      canCollect={canCollect}
      currentUserId={ctx.userId}
    />
  );
}
