//go:build !windows && !darwin

package main

func executePlatformCommand(command agentCommand) (commandResult, bool) {
	return commandResult{}, false
}
