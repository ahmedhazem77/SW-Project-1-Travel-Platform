# ModerationService: integration guide for Member 1

Member 6 provides `ModerationService` (GEN-09, GEN-10, GEN-07). Your admin controller owns the routes and the admin guard; it only calls this service.

**Setup:** add `ReportsModule` (`src/reports/reports.module.ts`) to your module's `imports`, then inject `ModerationService` (`src/reports/moderation.service.ts`). DTOs are in `src/reports/dto/report.dto.ts`.

Every method accepts ids as `string` or `ObjectId` and validates them. Errors are Nest HTTP exceptions, so you don't need to map them: **400** invalid id/type/action, **404** report or content not found, **409** report not pending.

## Methods

| Method | Returns | Throws |
|---|---|---|
| `listReports(query: ListReportsQueryDto)` | `Paginated<ReportDto>`: `{ data, page, limit, total, totalPages }` | 400 |
| `resolveReport(reportId, action, adminId, note?)` | `ReportDto` (updated report) | 400, 404, 409 |
| `hideContent(type, id, adminId)` | `ModerationResultDto` | 400, 404 |
| `unhideContent(type, id, adminId)` | `ModerationResultDto` | 400, 404 |
| `deleteContent(type, id, adminId)` | `ModerationResultDto` | 400, 404 |

- `ListReportsQueryDto`: `page`, `limit` (max 50), `status` (`pending|dismissed|action_taken|closed`), `targetType` (`post|comment|review`), `reason`, `targetId`, `sort` (`newest|oldest`). Use it directly as your `@Query()` DTO.
- `action`: `'dismiss' | 'hide' | 'delete'` (`ModerationAction`). `ResolveReportDto` = `{ action, note? }` is ready to use as your `@Body()`.
- `ReportDto`: `id, targetType, targetId, reason, description, snapshot { authorId, title, excerpt }, reporter { id, displayName, avatarUrl, memberSince }, status, action, closeReason, resolvedBy, resolutionNote, resolvedAt, createdAt, updatedAt`.
- `ModerationResultDto`: `{ targetType, targetId, action: 'hide'|'unhide'|'delete', changed, reportsClosed }`. `changed: false` means it was already in that state (e.g. hiding hidden content).

## What each action does (all in one DB transaction, plus an audit entry)
- **dismiss**: closes only that report (`dismissed`). The reporter is notified.
- **hide / delete**: acts on the content and closes **every** pending report on it (`action_taken`). The content author and every reporter are notified.
- **delete**: same cleanup as when the author deletes it. A post loses its comments, likes and image files; reports on its comments are closed (`parent_post_deleted`). A comment's post `commentCount` is updated.
- **hide/unhide comment**: keeps the post's `commentCount` equal to the number of visible comments.
- **review** (hide, unhide, delete): keeps the hotel's rating (average and count) equal to its visible reviews.
- Audit entries are written to your `auditlogs` collection through `AdminAuditLogger` (bound to `AuditLogger` in `ReportsModule`), in the moderation transaction, so GET /admin/audit-logs shows them. The temporary `moderation_audit_logs` collection no longer exists.

## Example admin controller

```ts
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.ADMIN)        // your guards
export class AdminModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('reports')                                                // GEN-09, GEN-10
  list(@Query() query: ListReportsQueryDto) {
    return this.moderation.listReports(query);
  }

  @Patch('reports/:id')                                          // GEN-10
  resolve(@Param('id') id: string, @Body() dto: ResolveReportDto, @CurrentUser() admin: { id: string }) {
    return this.moderation.resolveReport(id, dto.action, admin.id, dto.note);
  }

  @Delete('content/:type/:id')                                   // GEN-10, type = post | comment | review
  remove(@Param('type') type: string, @Param('id') id: string, @CurrentUser() admin: { id: string }) {
    return this.moderation.deleteContent(type, id, admin.id);
  }
}
```

`hideContent` / `unhideContent` can back extra routes if you want them (e.g. `PATCH /admin/content/:type/:id/hide`). Your controller needs a `ValidationPipe` for the DTOs (there is no global one yet).

## Not mine any more: airline moderator assignment (FLT-29)
The passenger export (`GET /api/flights/:id/passengers/export`) is Member 2's endpoint. Its airline moderator check is their `FLIGHT_IDENTITY.assertAirlineAssignment`, which you bind (see `docs/member2-flights.md` on their branch). Nothing is needed for Member 6.

**Role names:** this guide's examples and my code use `user | admin | airline_moderator | hotel_moderator`; Member 2 uses `traveler` instead of `user`. Please publish one role list for the team; I map mine in one place (`toFlightActor` in `src/tickets/member2.ports.ts`).
