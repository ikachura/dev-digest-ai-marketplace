Customers should be able to rate how their ticket was handled, over the API. Have the agent `sdd-engineering:spec-creator` write the spec for this. Show me all its questions first.

These points are mandatory:

1. A rating is a whole number from 1 to 5. Anything else is refused with status 422.
2. Only a closed ticket can be rated. For an open ticket the request is refused with status 409.
3. A rating can have a comment of at most 280 characters.
4. Ratings are not kept forever: each one is deleted automatically after a fixed retention period.
