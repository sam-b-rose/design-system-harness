export default {
  layoutComponent: "Stack",
  knownHallucinations: {
    Box: "Stack",
    Container: "Stack",
    Flex: "Stack",
    Grid: "Stack",
  } as Record<string, string>,
};
