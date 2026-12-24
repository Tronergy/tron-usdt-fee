// Command tron-usdt-fee prints the TRON fee of a USDT (TRC-20) transfer as JSON.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"

	tronusdtfee "github.com/Tronergy/tron-usdt-fee"
)

func main() {
	var options tronusdtfee.Options
	flag.StringVar(&options.From, "from", "", "sender address")
	flag.StringVar(&options.Amount, "amount", "1", "USDT to send")
	flag.StringVar(&options.Node, "node", "", "TRON node URL")
	flag.StringVar(&options.PriceAPI, "price-api", "", "rental price URL")
	flag.Usage = func() {
		fmt.Fprintln(os.Stderr, "Usage: tron-usdt-fee [flags] RECIPIENT")
		flag.PrintDefaults()
	}
	flag.Parse()
	if flag.NArg() != 1 {
		flag.Usage()
		os.Exit(2)
	}
	options.To = flag.Arg(0)
	fee, err := tronusdtfee.Estimate(context.Background(), options)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	encoder := json.NewEncoder(os.Stdout)
	encoder.SetIndent("", "  ")
	_ = encoder.Encode(fee)
}
