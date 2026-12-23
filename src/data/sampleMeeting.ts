import type { MeetingReport } from "@/types/meeting";

export const SAMPLE_MEETING_TITLE = "Product Launch Planning";

export const SAMPLE_MEETING_TRANSCRIPT = `[00:00:02] Maya: Maybe we should switch to Stripe.

[00:00:08] Ravi: Let's keep the current provider
for now. Agreed?

[00:00:12] Maya: Agreed. We will keep the current
provider.

[00:00:18] Ravi: I'll send the revised budget
by 15 January 2027.

[00:00:25] Maya: We need to test the checkout flow.

[00:00:31] Dev: I'll update the help page.

[00:00:38] Maya: Do we need legal approval?
That is still open.`;

export const ILLUSTRATIVE_SAMPLE_TITLE =
  "Q4 Release Readiness & Security Sign-Off (Illustrative Sample)";

export const ILLUSTRATIVE_SAMPLE_DATE = "2026-12-18";

export const ILLUSTRATIVE_SAMPLE_TRANSCRIPT = `[00:00:14] Maya Lin: Thanks everyone for joining the Q4 release readiness sync. Our goal today is to finalize the v2.4 rollout date and clear the remaining security items.
[00:00:42] David Park: Infrastructure staging is green. Load tests held steady at 2,500 requests per second with zero error spikes.
[00:01:15] Priya Nair: Before we lock the release window, we found one medium-severity dependency CVE in the PDF export worker. Upgrading to worker 3.2 resolves it.
[00:01:48] Maya Lin: Good catch. Let's make it an explicit decision: we will upgrade the PDF export worker to 3.2 before cutting the release branch. Does everyone agree?
[00:02:05] David Park: Agreed. I will run the worker upgrade PR and verify the container build by Tuesday at 5 PM.
[00:02:34] Samira Patel: For the enterprise onboarding guide, we still need updated screenshots for the audit log view. I can take that, though I need the staging feature flag enabled first.
[00:03:08] Maya Lin: Let's enable the audit-log staging flag today—someone on platform needs to flip that, and we'll also need a customer rollout email drafted before launch.
[00:03:45] Priya Nair: One open question: are we keeping legacy webhook retries at 24 hours or extending them to 72 hours for enterprise tenants? Finance and support had different views last week.
[00:04:19] David Park: We don't have support's latency numbers yet, so we can't settle the retry window today. Let's hold that until support shares their ticket volume breakdown.
[00:04:52] Maya Lin: Okay, webhook retry retention stays unresolved for now. Let's also confirm our release cutover date: we are shipping v2.4 on Thursday, December 24 at 09:00 UTC provided the worker CVE fix passes regression.`;

export const ILLUSTRATIVE_SAMPLE_REPORT: MeetingReport = {
  id: "illustrative-sample-q4-release",
  title: ILLUSTRATIVE_SAMPLE_TITLE,
  createdAt: "2026-12-18T10:30:00.000Z",
  updatedAt: "2026-12-18T10:30:00.000Z",
  sourceType: "transcript",
  segments: [
    {
      id: "S1",
      speaker: "Maya Lin",
      timestamp: "00:00:14",
      text: "Thanks everyone for joining the Q4 release readiness sync. Our goal today is to finalize the v2.4 rollout date and clear the remaining security items.",
    },
    {
      id: "S2",
      speaker: "David Park",
      timestamp: "00:00:42",
      text: "Infrastructure staging is green. Load tests held steady at 2,500 requests per second with zero error spikes.",
    },
    {
      id: "S3",
      speaker: "Priya Nair",
      timestamp: "00:01:15",
      text: "Before we lock the release window, we found one medium-severity dependency CVE in the PDF export worker. Upgrading to worker 3.2 resolves it.",
    },
    {
      id: "S4",
      speaker: "Maya Lin",
      timestamp: "00:01:48",
      text: "Good catch. Let's make it an explicit decision: we will upgrade the PDF export worker to 3.2 before cutting the release branch. Does everyone agree?",
    },
    {
      id: "S5",
      speaker: "David Park",
      timestamp: "00:02:05",
      text: "Agreed. I will run the worker upgrade PR and verify the container build by Tuesday at 5 PM.",
    },
    {
      id: "S6",
      speaker: "Samira Patel",
      timestamp: "00:02:34",
      text: "For the enterprise onboarding guide, we still need updated screenshots for the audit log view. I can take that, though I need the staging feature flag enabled first.",
    },
    {
      id: "S7",
      speaker: "Maya Lin",
      timestamp: "00:03:08",
      text: "Let's enable the audit-log staging flag today—someone on platform needs to flip that, and we'll also need a customer rollout email drafted before launch.",
    },
    {
      id: "S8",
      speaker: "Priya Nair",
      timestamp: "00:03:45",
      text: "One open question: are we keeping legacy webhook retries at 24 hours or extending them to 72 hours for enterprise tenants? Finance and support had different views last week.",
    },
    {
      id: "S9",
      speaker: "David Park",
      timestamp: "00:04:19",
      text: "We don't have support's latency numbers yet, so we can't settle the retry window today. Let's hold that until support shares their ticket volume breakdown.",
    },
    {
      id: "S10",
      speaker: "Maya Lin",
      timestamp: "00:04:52",
      text: "Okay, webhook retry retention stays unresolved for now. Let's also confirm our release cutover date: we are shipping v2.4 on Thursday, December 24 at 09:00 UTC provided the worker CVE fix passes regression.",
    },
  ],
  summarySections: [
    {
      heading: "Release Readiness & Security Posture",
      bullets: [
        {
          text: "Staging load tests passed at 2,500 req/s with zero error spikes.",
          segmentIds: ["S2"],
        },
        {
          text: "A medium-severity CVE in the PDF export worker blocked branch cutover until upgraded to version 3.2.",
          segmentIds: ["S3", "S4"],
        },
        {
          text: "v2.4 rollout is scheduled for Thursday, December 24 at 09:00 UTC, gated on regression sign-off.",
          segmentIds: ["S10"],
        },
      ],
    },
    {
      heading: "Enablement & Open Dependencies",
      bullets: [
        {
          text: "Audit log screenshots for the enterprise onboarding guide depend on flipping the staging feature flag.",
          segmentIds: ["S6", "S7"],
        },
        {
          text: "Enterprise webhook retry retention (24h vs. 72h) was deferred pending support ticket volume data.",
          segmentIds: ["S8", "S9", "S10"],
        },
      ],
    },
  ],
  decisions: [
    {
      id: "D1",
      kind: "explicit_decision",
      statement:
        "Upgrade the PDF export worker to version 3.2 before cutting the v2.4 release branch.",
      madeBy: "Maya Lin & David Park",
      evidence: [
        {
          segmentId: "S4",
          quote:
            "we will upgrade the PDF export worker to 3.2 before cutting the release branch.",
        },
        {
          segmentId: "S5",
          quote: "Agreed. I will run the worker upgrade PR",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
    {
      id: "D2",
      kind: "explicit_decision",
      statement:
        "Ship v2.4 on Thursday, December 24 at 09:00 UTC contingent on worker CVE regression passing.",
      madeBy: "Maya Lin",
      evidence: [
        {
          segmentId: "S10",
          quote:
            "we are shipping v2.4 on Thursday, December 24 at 09:00 UTC provided the worker CVE fix passes regression.",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
  ],
  actionItems: [
    {
      id: "A1",
      task: "Open PDF export worker 3.2 upgrade PR and verify container build",
      owner: "David Park",
      deadline: "Tuesday at 5 PM",
      missingOwner: false,
      missingDeadline: false,
      priority: "high",
      evidence: [
        {
          segmentId: "S5",
          quote:
            "I will run the worker upgrade PR and verify the container build by Tuesday at 5 PM.",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
    {
      id: "A2",
      task: "Update audit log screenshots for the enterprise onboarding guide",
      owner: "Samira Patel",
      deadline: null,
      missingOwner: false,
      missingDeadline: true,
      priority: "medium",
      evidence: [
        {
          segmentId: "S6",
          quote:
            "we still need updated screenshots for the audit log view. I can take that",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
    {
      id: "A3",
      task: "Enable the audit-log staging feature flag",
      owner: null,
      deadline: "Today",
      missingOwner: true,
      missingDeadline: false,
      priority: "high",
      evidence: [
        {
          segmentId: "S7",
          quote:
            "Let's enable the audit-log staging flag today—someone on platform needs to flip that",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
    {
      id: "A4",
      task: "Draft customer rollout email prior to launch",
      owner: null,
      deadline: null,
      missingOwner: true,
      missingDeadline: true,
      priority: "medium",
      evidence: [
        {
          segmentId: "S7",
          quote: "we'll also need a customer rollout email drafted before launch.",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
  ],
  unresolvedDiscussions: [
    {
      id: "U1",
      topic: "Enterprise webhook retry window (24h vs. 72h)",
      reason:
        "Support has not yet provided latency metrics and ticket volume breakdown needed to resolve Finance vs. Support disagreement.",
      participants: ["Priya Nair", "David Park", "Maya Lin"],
      evidence: [
        {
          segmentId: "S8",
          quote:
            "are we keeping legacy webhook retries at 24 hours or extending them to 72 hours for enterprise tenants?",
        },
        {
          segmentId: "S9",
          quote:
            "We don't have support's latency numbers yet, so we can't settle the retry window today.",
        },
      ],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
  ],
  interpretationsAndSuggestions: [
    {
      id: "I1",
      kind: "ai_interpretation",
      title: "Onboarding documentation is gated on unassigned platform flag work",
      rationale:
        "Samira cannot capture audit log screenshots until an unassigned platform owner enables the staging feature flag; assigning A3 promptly avoids delaying A2.",
      relatedSegmentIds: ["S6", "S7"],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
    {
      id: "I2",
      kind: "ai_suggestion",
      title: "Assign explicit owner and due date for customer rollout email",
      rationale:
        "The rollout email (A4) has neither an owner nor a concrete deadline ahead of the Dec 24 cutover.",
      relatedSegmentIds: ["S7", "S10"],
      reviewStatus: "pending",
      provenance: "ai",
      wasEdited: false,
      reviewerNotes: null,
      reviewerSuppliedFields: [],
    },
  ],
  generationMeta: {
    model: "illustrative-stage-2-sample",
    regeneratedCount: 0,
    lastRegeneratedAt: null,
  },
};
