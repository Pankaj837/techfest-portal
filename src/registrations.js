// Which documents the organiser panel deletes with a registration.

// The UTR claim is deleted too, which frees the UTR, but only while it still belongs to this registration. Once a
// claim has been deleted by hand, a newer registration may hold the same UTR, and its claim must stay.
export function ownsClaim(registration, claim) {
    return typeof registration.utr === "string" && claim?.registrationId === registration.id;
}
