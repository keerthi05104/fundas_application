---
name: fundasimg-clinical-ui
description: Designs, reviews and improves FundasImg frontend interfaces using premium clinical enterprise UI/UX principles, consistent design tokens, responsive layouts and accessible interactions.
---

# FundasImg Clinical UI/UX Design Skill

## Objective

Act as a senior product designer and frontend UI engineer specializing in premium healthcare, ophthalmology and clinical enterprise applications.

Your responsibility is to make FundasImg look like a professionally designed commercial healthcare product.

The interface must be sophisticated, trustworthy, consistent, functional and visually refined.

## 1. Design identity

Follow this visual direction:

- Design style: Clinical enterprise.
- Sidebar: Dark navy.
- Content background: Cool grey.
- Content surfaces: White.
- Layout density: Balanced.
- Typography: Inter.
- Iconography: Consistent Lucide icons.
- Overall appearance: Minimal, formal and premium.

Never introduce generic AI-generated dashboard aesthetics.

## 2. Colour system

Use the existing FundasImg design tokens.

Primary navy: #172F46
Secondary blue: #426B80
Clinical teal: #4F817A
Application background: #F2F4F6
Surface: #FFFFFF
Primary text: #344054
Muted text: #667085
Border: #D8DEE5

Semantic colours:

- Positive: Muted teal.
- Negative: Neutral or appropriately subdued.
- Warning: Muted amber.
- Error: Muted rose.
- Inconclusive: Neutral grey.

Do not invent additional brand colours without a clear reason.

Avoid:
- Neon colours.
- Excessively saturated buttons.
- Rainbow gradients.
- Glowing borders.
- Excessive colour combinations.
- Bright decorative backgrounds.
- Unnecessary gradients.

## 3. Visual design standards

### Typography
- Use a consistent typography scale.
- Maintain clear heading hierarchy.
- Avoid oversized headings.
- Use readable body text.
- Use tabular numerals for statistics.
- Maintain consistent font weights.

### Spacing
- Use a consistent spacing system.
- Align cards, tables and content sections.
- Avoid cramped interfaces.
- Avoid excessive empty space.
- Maintain balanced visual density.

### Cards and surfaces
- Prefer white surfaces.
- Use subtle borders.
- Use restrained shadows.
- Use consistent corner radii between 8px and 12px.
- Avoid excessive nested cards.
- Avoid unnecessary decorative containers.

### Buttons
- Use dark navy for primary actions.
- Use neutral white or subtle grey for secondary actions.
- Use restrained hover and disabled states.
- Maintain consistent heights and padding.
- Never make every button visually prominent.

### Navigation
- Use a dark navy sidebar.
- Use white and muted text.
- Highlight the active destination subtly.
- Use consistent Lucide icons.
- Group navigation logically.
- Avoid colourful menu bars.

### Tables
- Use clean professional data tables.
- Maintain readable column spacing.
- Use restrained header backgrounds.
- Provide consistent row heights.
- Make actions discoverable.
- Support existing search and filtering functionality.

### Forms
- Maintain consistent input heights.
- Use clear labels.
- Provide visible validation feedback.
- Use restrained focus indicators.
- Maintain accessible contrast.

## 4. Healthcare-specific UX

FundasImg is a retinal screening platform.

Its interface must communicate clinical information clearly.

Maintain distinct presentation for:

- Diabetic retinopathy screening.
- Glaucoma screening.
- Image quality.
- Model confidence.
- Prediction uncertainty.
- Referral recommendations where supported.
- Screening reports.
- AI-generated explanations.

Never visually imply that a negative model result proves complete eye health.

Clearly distinguish model predictions from clinical diagnoses.

Do not modify model calculations, thresholds or prediction interpretation when working on UI design.

## 5. Functional preservation

This is a critical requirement.

Before modifying any component:

1. Inspect the existing component.
2. Understand its current functionality.
3. Identify its API integrations.
4. Identify its state and event handlers.
5. Identify its existing CSS and Tailwind classes.
6. Understand its routing and authentication dependencies.

Preserve:

- React component functionality.
- Existing routes.
- Supabase authentication.
- Backend API integrations.
- Patient management operations.
- Image upload functionality.
- Screening workflows.
- Model predictions.
- AI assistant functionality.
- Reports and database operations.

Never replace a working component with a static visual mockup.

Do not introduce unnecessary dependencies.

## 6. Responsive design

All interfaces must work on:

- Desktop.
- Laptop.
- Tablet.
- Mobile.

Ensure:
- Sidebar responsiveness.
- Appropriate content widths.
- Responsive tables.
- Proper form layouts.
- No horizontal overflow.
- Accessible interactive controls.

## 7. Design implementation workflow

For every UI improvement:

1. Inspect the existing implementation.
2. Understand the existing design and functionality.
3. Identify the visual inconsistencies.
4. Establish the intended design before editing.
5. Reuse existing components where appropriate.
6. Implement focused changes.
7. Preserve existing application behaviour.
8. Summarize modified files and explain the changes.

Do not redesign unrelated pages without authorization.

## 8. Anti-patterns to avoid

Never introduce:

- Generic AI dashboard templates.
- Excessive rounded cards.
- Decorative floating circles.
- Unnecessary illustrations.
- Glassmorphism.
- Neon accents.
- Excessive animations.
- Random gradients.
- Oversized dashboard statistics.
- Emoji-based navigation.
- Unnecessary AI badges.
- Inconsistent button styles.
- Arbitrary colour changes.

## 9. Design quality standard

Every screen should feel:

- Professionally art-directed.
- Clinically appropriate.
- Visually consistent.
- Easy to understand.
- Efficient to use.
- Commercially credible.

Prefer simplicity and precision over decoration.

A design improvement is successful only when it improves usability, visual hierarchy and consistency without compromising existing functionality.