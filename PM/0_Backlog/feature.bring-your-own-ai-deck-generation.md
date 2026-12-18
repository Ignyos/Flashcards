# Adding a bring-your-own AI deck-generation workflow

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Give developer-minded users a provider-agnostic prompt they can paste into their
own AI tool to generate flashcard decks that can be imported into the application.

## Acceptance criteria

- [ ] Review the Settings import/export format and align the prompt's required
      output with the existing import flow, documenting any format changes needed.
- [ ] Add a copyable prompt to the public README that works with user-selected AI
      providers without requiring an in-app provider integration or credentials.
- [ ] Support generating one or more standalone decks, as well as a set of related
      decks when the import format supports grouping.
- [ ] Keep this workflow out of the application UI in its initial release.
- [ ] Validate that representative AI-generated output can be imported through the
      existing Settings flow, or document the import changes required first.

## Notes

The target audience is developer-minded users initially. AI use is initiated by the
user outside the application; the app provides the prompt and import path.
