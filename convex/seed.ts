import { internalMutation } from "./_generated/server";

/**
 * Optional local development seed script (internal-only; cannot be called from client!).
 * Run once via: `npx convex run seed:seedSampleData`
 */
export const seedSampleData = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existingTools = await ctx.db.query("tools").take(1);
    if (existingTools.length > 0) {
      return { seeded: false, reason: "Tools already exist." };
    }

    const now = Date.now();
    const mayaId = await ctx.db.insert("users", {
      clerkId: "seed_maya_demo",
      displayName: "Maya R.",
      email: "maya.demo@example.invalid",
      role: "user",
      isTrustedLender: true,
      createdAt: now - 86_400_000 * 14,
      updatedAt: now - 86_400_000 * 2,
    });

    const omarId = await ctx.db.insert("users", {
      clerkId: "seed_omar_demo",
      displayName: "Omar K.",
      email: "omar.demo@example.invalid",
      role: "user",
      isTrustedLender: false,
      createdAt: now - 86_400_000 * 10,
      updatedAt: now - 86_400_000,
    });

    const drillId = await ctx.db.insert("tools", {
      ownerId: mayaId,
      name: "DeWalt 20V Cordless Hammer Drill",
      category: "power_tools",
      condition: "like_new",
      description: "Includes two charged 5Ah batteries, charger, and masonry bit set.",
      status: "available",
      createdAt: now - 86_400_000 * 5,
      updatedAt: now - 86_400_000 * 5,
    });

    await ctx.db.insert("tools", {
      ownerId: mayaId,
      name: "Fiskars Telescopic Tree Pruner",
      category: "garden",
      condition: "good",
      description: "Reaches up to 4 meters; freshly sharpened bypass blade.",
      status: "available",
      createdAt: now - 86_400_000 * 4,
      updatedAt: now - 86_400_000 * 4,
    });

    await ctx.db.insert("tools", {
      ownerId: omarId,
      name: "KitchenAid Artisan Stand Mixer",
      category: "kitchen",
      condition: "like_new",
      description: "5-quart stainless bowl with whisk, dough hook, and flat beater.",
      status: "available",
      createdAt: now - 86_400_000 * 3,
      updatedAt: now - 86_400_000 * 3,
    });

    const tentId = await ctx.db.insert("tools", {
      ownerId: omarId,
      name: "REI 3-Person Waterproof Dome Tent",
      category: "camping",
      condition: "good",
      description: "Aluminum poles, rainfly, footprint, and stakes packed in carry bag.",
      status: "loaned",
      createdAt: now - 86_400_000 * 9,
      updatedAt: now - 86_400_000 * 6,
    });

    await ctx.db.insert("tools", {
      ownerId: mayaId,
      name: "Torque Wrench 3/8-Inch Drive",
      category: "automotive",
      condition: "good",
      description: "10–80 ft-lb calibrated click wrench inside hard case.",
      status: "available",
      createdAt: now - 86_400_000 * 2,
      updatedAt: now - 86_400_000 * 2,
    });

    // Seed one overdue approved loan to test `02-overdue-loan-reminders.json` immediately
    const pastStart = new Date(now - 86_400_000 * 8).toISOString().slice(0, 10);
    const pastEnd = new Date(now - 86_400_000 * 2).toISOString().slice(0, 10);

    const overdueLoanId = await ctx.db.insert("loans", {
      toolId: tentId,
      ownerId: omarId,
      borrowerId: mayaId,
      startDate: pastStart,
      endDate: pastEnd,
      status: "approved",
      note: "Weekend trail trip — will dry rainfly before returning.",
      decidedAt: now - 86_400_000 * 9,
      reminderCount: 1,
      lastReminderDate: new Date(now - 86_400_000).toISOString().slice(0, 10),
      lastReminderStatus: "sent",
      createdAt: now - 86_400_000 * 9,
      updatedAt: now - 86_400_000,
    });

    await ctx.db.insert("automationEvents", {
      idempotencyKey: `overdue:${overdueLoanId}:${new Date(now - 86_400_000).toISOString().slice(0, 10)}`,
      loanId: overdueLoanId,
      eventType: "overdue_reminder",
      direction: "inbound",
      status: "sent",
      channel: "n8n_mock_log",
      summary: "Overdue reminder delivered (1 day past due)",
      workflowName: "02-overdue-loan-reminders",
      attempt: 1,
      createdAt: now - 86_400_000,
      updatedAt: now - 86_400_000,
    });

    return { seeded: true, sampleToolId: drillId, overdueLoanId };
  },
});
