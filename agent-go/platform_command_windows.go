//go:build windows

package main

func executePlatformCommand(command agentCommand) (commandResult, bool) {
	return commandResult{}, false
}
